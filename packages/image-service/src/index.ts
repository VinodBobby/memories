// Load environment variables FIRST, before any other imports
import './load-env';

import express from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs/promises';
import { processImage } from './image-processor';
import { createPhotoRecord } from './db-client';
import { RAW_EXTENSIONS } from './raw-converter';

const app = express();
const PORT = parseInt(process.env.PORT || '8081', 10);
const INSTANCE_ID = process.env.INSTANCE_ID || process.env.HOSTNAME || 'unknown';
const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(process.cwd(), 'uploads');
const PROCESSED_DIR = process.env.PROCESSED_DIR
  ? path.resolve(process.env.PROCESSED_DIR)
  : path.join(process.cwd(), 'processed');

// Ensure directories exist on startup
async function ensureDirectories() {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.mkdir(PROCESSED_DIR, { recursive: true });
  } catch (error) {
    console.error('[Image Service] Failed to create directories:', error);
    throw error;
  }
}

// CORS configuration
const allowedOrigins =
  process.env.ALLOWED_ORIGINS?.split(',').map((origin) => origin.trim()) || [
    'http://localhost:8080',
  ];

// Log allowed origins for debugging
console.log('[Image Service] CORS allowed origins:', allowedOrigins);

const corsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) {
      return callback(null, true);
    }
    
    // Check if origin is in allowed list or wildcard is enabled
    if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn('[Image Service] CORS blocked origin:', origin);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: false,
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
};

app.use(cors(corsOptions));

app.use(express.json());

// Add instance identifier to all responses (helps debug multi-instance / tunnel routing issues)
app.use((_req, res, next) => {
  res.setHeader('X-Image-Service-Instance', INSTANCE_ID);
  next();
});

// Simple API key authentication middleware for cache purge
function authenticatePurgeRequest(req: express.Request, res: express.Response, next: express.NextFunction) {
  const apiKey = req.headers['x-api-key'] || req.body.apiKey;
  const expectedKey = process.env.CACHE_PURGE_API_KEY;

  if (!expectedKey) {
    console.warn('[Image Service] CACHE_PURGE_API_KEY not set - purge endpoint disabled');
    return res.status(503).json({ error: 'Cache purge not configured' });
  }

  if (!apiKey || apiKey !== expectedKey) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

// Supported image formats (formats that can be processed)
const SUPPORTED_IMAGE_MIMETYPES = [
  // Standard formats
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  // Additional formats
  'image/bmp',
  'image/tiff',
  'image/tif',
  'image/avif',
  'image/heif',
  'image/heic',
  'image/svg+xml',
  // RAW formats (will be converted before processing)
  'image/x-canon-cr2',
  'image/x-canon-cr3',
  'image/x-nikon-nef',
  'image/x-sony-arw',
  'image/x-fuji-raf',
  'image/x-olympus-orf',
  'image/x-panasonic-rw2',
  'image/x-pentax-pef',
  'image/x-adobe-dng',
  'image/x-raw',
  'application/octet-stream', // Some RAW files use this
];

const upload = multer({
  dest: UPLOAD_DIR,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB limit (increased for RAW files)
  },
  fileFilter: (req, file, cb) => {
    // Check MIME type
    if (file.mimetype && SUPPORTED_IMAGE_MIMETYPES.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
      return;
    }
    
    // Fallback: Check file extension for supported formats
    const ext = file.originalname.toLowerCase().split('.').pop();
    const supportedExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tiff', 'tif', 'avif', 'heif', 'heic', 'svg'];
    
    if (ext && (supportedExtensions.includes(ext) || RAW_EXTENSIONS.includes(ext as typeof RAW_EXTENSIONS[number]))) {
      cb(null, true);
      return;
    }
    
    // Default: accept if it starts with image/
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
      return;
    }
    
    cb(new Error(`Unsupported file type: ${file.mimetype}. Supported formats: JPG, PNG, GIF, WebP, BMP, TIFF, AVIF, HEIF, HEIC, SVG, RAW (CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, DNG)`));
  },
});

app.get('/health', async (req, res) => {
  try {
    const health = {
      status: 'ok',
      service: 'image-service',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '1.0.0',
      checks: {
        database: 'unknown',
        disk: 'unknown',
      },
    };

    // Check database connection
    try {
      const { getClient } = await import('./db-client');
      const db = getClient();
      
      // Try a simple query - service_role should bypass RLS
      // Use galleries table (required for health check) or fallback to photos
      let queryError = null;
      
      // Try galleries first (used in health check)
      const galleriesResult = await db.from('galleries').select('id').limit(1);
      queryError = galleriesResult.error;
      
      // If galleries fails, try photos as fallback
      if (queryError) {
        console.warn('[Health Check] Galleries query failed, trying photos:', queryError.message);
        const photosResult = await db.from('photos').select('id').limit(1);
        queryError = photosResult.error;
      }
      
      if (queryError) {
        console.error('[Health Check] Database query error:', {
          message: queryError.message,
          code: queryError.code,
          details: queryError.details,
          hint: queryError.hint,
        });
        health.checks.database = 'error';
      } else {
        health.checks.database = 'ok';
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      console.error('[Health Check] Database connection failed:', {
        message: errorMessage,
        stack: errorStack,
      });
      health.checks.database = 'error';
    }

    // Check disk space for upload and processed directories
    try {
      const stats = await Promise.all([
        fs.stat(UPLOAD_DIR).catch(() => null),
        fs.stat(PROCESSED_DIR).catch(() => null),
      ]);
      health.checks.disk = stats.every((stat) => stat !== null) ? 'ok' : 'error';
    } catch {
      health.checks.disk = 'error';
    }

    // Determine overall status
    const allChecksOk = Object.values(health.checks).every((check) => check === 'ok');
    const statusCode = allChecksOk ? 200 : 503;

    res.status(statusCode).json(health);
  } catch (error) {
    res.status(503).json({
      status: 'error',
      service: 'image-service',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    const { gallery_id, user_id } = req.body;

    if (!gallery_id || !user_id) {
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Missing gallery_id or user_id' });
    }

    const result = await processImage(
      req.file.path,
      req.file.originalname,
      UPLOAD_DIR,
      PROCESSED_DIR
    );

    // Service role key bypasses RLS - no user token needed
    const photoRecord = await createPhotoRecord({
      gallery_id,
      user_id,
      original_filename: req.file.originalname,
      storage_path: result.original_path,
      webp_path: result.webp_path,
      thumbnail_path: result.thumbnail_path,
      width: result.width,
      height: result.height,
      file_size: result.file_size,
      mime_type: req.file.mimetype,
    });

    res.json({
      success: true,
      photo: photoRecord,
    });
  } catch (error) {
    console.error('Upload error:', error);
    if (req.file) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Upload failed',
    });
  }
});

// Custom handler for processed images with better error handling and logging
app.use('/processed', async (req, res, next) => {
  // Handle OPTIONS preflight requests
  if (req.method === 'OPTIONS') {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else if (allowedOrigins.includes('*')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400'); // 24 hours
    return res.status(204).end();
  }
  
  // Only handle GET requests
  if (req.method !== 'GET') {
    return next();
  }

  try {
    // Extract the file path after /processed/
    // When using app.use('/processed', ...), Express typically strips the '/processed' prefix
    // So req.path will be the remaining path (e.g., '/file.webp' for '/processed/file.webp')
    // But handle both cases: prefix stripped and prefix still present
    let requestedFile = req.path;
    
    // If path still contains /processed/, remove it (fallback case)
    if (requestedFile.startsWith('/processed/')) {
      requestedFile = requestedFile.substring('/processed/'.length);
    } else if (requestedFile.startsWith('/processed')) {
      requestedFile = requestedFile.substring('/processed'.length);
    }
    
    // Remove leading slash(es)
    requestedFile = requestedFile.replace(/^\/+/, '');
    
    // If path is empty, there's no file
    if (!requestedFile) {
      return next();
    }

    const filePath = path.join(PROCESSED_DIR, requestedFile);
    
    // Security: ensure the resolved path is within PROCESSED_DIR
    const resolvedPath = path.resolve(filePath);
    const resolvedDir = path.resolve(PROCESSED_DIR);
    if (!resolvedPath.startsWith(resolvedDir)) {
      console.warn('[Image Service] Path outside processed directory:', {
        requestedFile,
        resolvedPath,
        processedDir: resolvedDir,
        reqPath: req.path,
        reqUrl: req.url,
      });
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Check if file exists
    let stats;
    try {
      stats = await fs.stat(resolvedPath);
      if (!stats.isFile()) {
        console.warn('[Image Service] Requested processed path is not a file:', {
          requestedFile,
          resolvedPath,
          processedDir: resolvedDir,
          reqPath: req.path,
          reqUrl: req.url,
        });
        return res.status(404).json({ error: 'Not a file' });
      }
    } catch (error) {
      console.warn('[Image Service] Processed file not found:', {
        requestedFile,
        resolvedPath,
        processedDir: resolvedDir,
        reqPath: req.path,
        reqUrl: req.url,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return res.status(404).json({
        error: 'File not found',
        path: req.path,
        requestedFile,
        resolvedPath,
      });
    }

    // Set proper Content-Type based on file extension
    const ext = path.extname(resolvedPath).toLowerCase();
    const contentTypeMap: Record<string, string> = {
      '.webp': 'image/webp',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.bmp': 'image/bmp',
      '.tiff': 'image/tiff',
      '.tif': 'image/tiff',
      '.avif': 'image/avif',
      '.heif': 'image/heif',
      '.heic': 'image/heic',
      '.svg': 'image/svg+xml',
    };
    
    const contentType = contentTypeMap[ext] || 'image/jpeg';
    
    // Set CORS headers explicitly to prevent ORB (Opaque Response Blocking)
    // Images need CORS headers to be accessible cross-origin in browsers
    // These must be set before sendFile to ensure they're included in the response
    const origin = req.headers.origin;
    
    // For image requests, always set CORS headers to prevent ORB blocking
    // Prefer wildcard if configured, otherwise use the requesting origin
    // Images are generally safe to serve cross-origin
    if (allowedOrigins.includes('*')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    } else {
      // For images, be permissive to prevent ORB blocking
      // Use the requesting origin if provided, otherwise use wildcard
      res.setHeader('Access-Control-Allow-Origin', origin || '*');
    }
    
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    
    // Set Content-Type header (required to prevent ORB blocking)
    res.setHeader('Content-Type', contentType);
    
    // Cache-Control for Cloudflare: no expiry (10 years) with immutable flag
    // Content-based hashing in filename ensures cache busting when content changes
    res.setHeader('Cache-Control', 'public, max-age=315360000, immutable');
    res.setHeader('ETag', `"${stats.mtime.getTime()}"`);
    
    // Serve the file - headers set above will be included in response
    res.sendFile(resolvedPath);
  } catch (error) {
    console.error('[Image Service] Error serving file:', error instanceof Error ? error.message : error);
    res.status(500).json({
      error: 'Internal server error',
    });
  }
});

// Cache purge endpoint
app.post('/api/cache/purge', authenticatePurgeRequest, async (req, res) => {
  try {
    const { paths, purgeAll } = req.body;

    if (!paths && !purgeAll) {
      return res.status(400).json({ error: 'Either "paths" array or "purgeAll" flag required' });
    }

    const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL || process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL;
    const cloudflareZoneId = process.env.CLOUDFLARE_ZONE_ID;
    const cloudflareApiToken = process.env.CLOUDFLARE_API_TOKEN;

    const results: Array<{ path: string; purged: boolean; method: string; error?: string }> = [];

    // If Cloudflare API is configured, use it for purging
    if (cloudflareZoneId && cloudflareApiToken && cdnUrl) {
      try {
        const purgeUrls: string[] = [];

        if (purgeAll) {
          // Purge all processed images (wildcard)
          const cdnBase = new URL(cdnUrl).origin;
          purgeUrls.push(`${cdnBase}/processed/*`);
        } else if (Array.isArray(paths)) {
          // Purge specific paths
          for (const filePath of paths) {
            const fullUrl = filePath.startsWith('http') 
              ? filePath 
              : `${cdnUrl}/processed/${filePath}`;
            purgeUrls.push(fullUrl);
          }
        }

        if (purgeUrls.length > 0) {
          const purgeResponse = await fetch(
            `https://api.cloudflare.com/client/v4/zones/${cloudflareZoneId}/purge_cache`,
            {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${cloudflareApiToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ files: purgeUrls }),
            }
          );

          const purgeData = await purgeResponse.json() as { success: boolean; errors?: unknown[] };

          if (purgeData.success) {
            for (const url of purgeUrls) {
              results.push({
                path: url,
                purged: true,
                method: 'cloudflare-api',
              });
            }
          } else {
            throw new Error(`Cloudflare API error: ${JSON.stringify(purgeData.errors)}`);
          }
        }
      } catch (error) {
        console.error('[Image Service] Cloudflare purge error:', error);
        return res.status(500).json({
          error: 'Failed to purge cache via Cloudflare API',
          details: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    } else {
      // Fallback: Manual cache invalidation via file modification
      // This works by touching files to change their mtime, which invalidates ETag-based caches
      try {
        if (purgeAll) {
          // Touch all processed files
          const files = await fs.readdir(PROCESSED_DIR);
          const processedFiles = files.filter(f => f.endsWith('.webp'));
          
          for (const file of processedFiles) {
            const filePath = path.join(PROCESSED_DIR, file);
            const now = new Date();
            await fs.utimes(filePath, now, now);
            results.push({
              path: file,
              purged: true,
              method: 'file-touch',
            });
          }
        } else if (Array.isArray(paths)) {
          // Touch specific files
          for (const filePath of paths) {
            const resolvedPath = path.join(PROCESSED_DIR, filePath);
            const resolvedDir = path.resolve(PROCESSED_DIR);
            const resolved = path.resolve(resolvedPath);
            
            if (!resolved.startsWith(resolvedDir)) {
              results.push({
                path: filePath,
                purged: false,
                method: 'file-touch',
                error: 'Path outside processed directory',
              });
              continue;
            }

            try {
              const now = new Date();
              await fs.utimes(resolved, now, now);
              results.push({
                path: filePath,
                purged: true,
                method: 'file-touch',
              });
            } catch (error) {
              results.push({
                path: filePath,
                purged: false,
                method: 'file-touch',
                error: error instanceof Error ? error.message : 'Unknown error',
              });
            }
          }
        }
      } catch (error) {
        console.error('[Image Service] File touch purge error:', error);
        return res.status(500).json({
          error: 'Failed to purge cache via file touch',
          details: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    res.json({
      success: true,
      purged: results.length,
      method: cloudflareZoneId && cloudflareApiToken ? 'cloudflare-api' : 'file-touch',
      results,
    });
  } catch (error) {
    console.error('[Image Service] Cache purge error:', error);
    res.status(500).json({
      error: 'Failed to purge cache',
      details: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Image Service] Error:', err.message || err);
  res.status(500).json({ error: 'Internal server error' });
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Image Service] Unhandled Rejection at:', promise, 'reason:', reason);
  // Don't exit - log and continue
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('[Image Service] Uncaught Exception:', error);
  // Exit on uncaught exceptions as they indicate a critical error
  process.exit(1);
});

// Start server after directories are initialized
ensureDirectories()
  .then(() => {
    console.log('[Image Service] Starting with directories:', {
      uploadDir: UPLOAD_DIR,
      processedDir: PROCESSED_DIR,
      instanceId: INSTANCE_ID,
      port: PORT,
    });
    
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`[Image Service] Server started successfully on port ${PORT}`);
      console.log(`[Image Service] Health check available at http://0.0.0.0:${PORT}/health`);
    });
    
    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        console.error(`[Image Service] Port ${PORT} is already in use`);
      } else {
        console.error('[Image Service] Server error:', error);
      }
      process.exit(1);
    });
  })
  .catch((error) => {
    console.error('[Image Service] Critical: Cannot initialize directories', error);
    process.exit(1);
  });

