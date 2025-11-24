// Load environment variables FIRST, before any other imports
import './load-env';

import express from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs/promises';
import { processImage } from './image-processor';
import { createPhotoRecord } from './db-client';

const app = express();
const PORT = process.env.PORT || 8081;
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
const PROCESSED_DIR =
  process.env.PROCESSED_DIR || path.join(process.cwd(), 'processed');

// Ensure directories exist on startup
async function ensureDirectories() {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.mkdir(PROCESSED_DIR, { recursive: true });
    console.log(`[Image Service] Directories initialized:`);
    console.log(`  Upload: ${UPLOAD_DIR}`);
    console.log(`  Processed: ${PROCESSED_DIR}`);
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

const corsOptions = {
  origin: allowedOrigins.includes('*') ? true : allowedOrigins,
  credentials: false,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

app.use(express.json());

const upload = multer({
  dest: UPLOAD_DIR,
  limits: {
    fileSize: 50 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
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
      const { error } = await db.from('galleries').select('id').limit(1);
      health.checks.database = error ? 'error' : 'ok';
    } catch (error) {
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

app.use('/processed', express.static(PROCESSED_DIR));

app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

// Start server after directories are initialized
ensureDirectories()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Image service running on port ${PORT}`);
      console.log(`Upload directory: ${UPLOAD_DIR}`);
      console.log(`Processed directory: ${PROCESSED_DIR}`);
    });
  })
  .catch((error) => {
    console.error('[Image Service] Critical: Cannot initialize directories', error);
    process.exit(1);
  });

