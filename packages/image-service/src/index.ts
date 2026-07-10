// Load environment variables FIRST, before any other imports
import './load-env';

import express from 'express';
import multer from 'multer';
import cors from 'cors';
import path from 'path';
import fs from 'fs/promises';
import sharp from 'sharp';
import { monitorEventLoopDelay } from 'perf_hooks';
import { IMAGE_PROCESSING_SPEC_VERSION, processImage } from './image-processor';
import { processVideo, isVideoFile, SUPPORTED_VIDEO_MIMETYPES } from './video-processor';
import { createPhotoRecord, createVideoRecord, getClient } from './db-client';
import { RAW_EXTENSIONS } from './raw-converter';
import { createConcurrencyLimiter } from './concurrency-limiter';
import { ProcessingQueue } from './processing-queue';
import { createReprocessJobManager } from './reprocess-gallery';

const app = express();
const PORT = parseInt(process.env.PORT || '8081', 10);
const INSTANCE_ID = process.env.INSTANCE_ID || process.env.HOSTNAME || 'unknown';
const PROCESSED_ASSET_CACHE_CONTROL = 'public, max-age=315360000, immutable';
const SOCIAL_PREVIEW_PREFIX = 'social/';
const SOCIAL_PREVIEW_WIDTH = 1200;
const SOCIAL_PREVIEW_HEIGHT = 630;
const SOCIAL_PREVIEW_QUALITY = 85;
const SENTINEL_PROCESSED_FILE = '59046e6b-2977-4ae0-8e8a-30fc456f989e-luxury_body-thumb.webp';
const SENTINEL_READ_TIMEOUT_MS = 2000;
const UPLOAD_DIR = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(process.cwd(), 'uploads');
const PROCESSED_DIR = process.env.PROCESSED_DIR
  ? path.resolve(process.env.PROCESSED_DIR)
  : path.join(process.cwd(), 'processed');
const VIDEO_DIR = process.env.VIDEO_DIR
  ? path.resolve(process.env.VIDEO_DIR)
  : path.join(process.cwd(), 'videos');

const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT_IMAGE_REQUESTS || '32', 10);
const MAX_QUEUED = parseInt(process.env.MAX_QUEUED_IMAGE_REQUESTS || '128', 10);
const QUEUE_TIMEOUT_MS = 10_000;

const MAX_CONCURRENT_VIDEO_STREAMS = parseInt(process.env.MAX_CONCURRENT_VIDEO_STREAMS || '8', 10);
const MAX_QUEUED_VIDEO_STREAMS = parseInt(process.env.MAX_QUEUED_VIDEO_STREAMS || '200', 10);
const VIDEO_QUEUE_TIMEOUT_MS = parseInt(process.env.VIDEO_QUEUE_TIMEOUT_MS || '30000', 10);

const imageLimiter = createConcurrencyLimiter({
  maxConcurrent: MAX_CONCURRENT,
  maxQueued: MAX_QUEUED,
  queueTimeoutMs: QUEUE_TIMEOUT_MS,
});

const videoStreamLimiter = createConcurrencyLimiter({
  maxConcurrent: MAX_CONCURRENT_VIDEO_STREAMS,
  maxQueued: MAX_QUEUED_VIDEO_STREAMS,
  queueTimeoutMs: VIDEO_QUEUE_TIMEOUT_MS,
});

const MAX_CONCURRENT_IMAGE_PROCESSING = parseInt(process.env.MAX_CONCURRENT_IMAGE_PROCESSING || '2', 10);
const MAX_CONCURRENT_VIDEO_PROCESSING = parseInt(process.env.MAX_CONCURRENT_VIDEO_PROCESSING || '1', 10);
const imageQueue = new ProcessingQueue(MAX_CONCURRENT_IMAGE_PROCESSING, 'image');
const videoQueue = new ProcessingQueue(MAX_CONCURRENT_VIDEO_PROCESSING, 'video');
const reprocessJobs = createReprocessJobManager({
  processedDir: PROCESSED_DIR,
  imageQueue,
});

let seenCfRay = false;

const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
eventLoopDelay.enable();

type HealthResponse = {
  status: string;
  service: string;
  timestamp: string;
  uptime: number;
  version: string;
  checks: {
    database: string;
    disk: string;
    processedFile: string;
    databaseError?: {
      message: string;
      code?: string;
      details?: string;
      hint?: string;
    };
    processedFileError?: {
      message: string;
      code?: string;
      path: string;
    };
  };
};

const requestMetrics = new Map<string, { count: number; durationMs: number }>();

function normalizeMetricsPath(req: express.Request) {
  if (req.path.startsWith('/processed/')) return '/processed/*';
  if (req.path.startsWith('/videos/')) return '/videos/*';
  if (req.path.startsWith('/api/files')) return '/api/files';
  if (req.path.startsWith('/api/cache/purge')) return '/api/cache/purge';
  if (req.path.startsWith('/api/upload/status')) return '/api/upload/status';
  if (req.path.startsWith('/api/upload')) return '/api/upload';
  return req.path || '/';
}

function recordRequestMetric(method: string, route: string, statusCode: number, durationMs: number) {
  const key = `${method} ${route} ${statusCode}`;
  const current = requestMetrics.get(key) || { count: 0, durationMs: 0 };
  current.count++;
  current.durationMs += durationMs;
  requestMetrics.set(key, current);
}

function escapePrometheusLabel(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

async function buildReadinessHealth(): Promise<{ health: HealthResponse; statusCode: number }> {
  const health: HealthResponse = {
    status: 'ok',
    service: 'image-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0',
    checks: {
      database: 'unknown',
      disk: 'unknown',
      processedFile: 'unknown',
    },
  };

  try {
    const { getClient } = await import('./db-client');
    const db = getClient();

    const galleriesResult = await db.from('galleries').select('id').limit(1);
    const photosResult = await db.from('photos').select('id').limit(1);

    const galleriesError = galleriesResult.error;
    const photosError = photosResult.error;

    if (galleriesError || photosError) {
      const error = galleriesError || photosError;
      const errorDetails = {
        message: error?.message || 'Unknown database error',
        code: error?.code,
        details: error?.details,
        hint: error?.hint,
      };

      console.error('[Readiness Check] Database query error:', errorDetails);
      health.checks.database = 'error';
      health.checks.databaseError = errorDetails;
    } else {
      health.checks.database = 'ok';
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const errorStack = error instanceof Error ? error.stack : undefined;
    console.error('[Readiness Check] Database connection failed:', {
      message: errorMessage,
      stack: errorStack,
    });
    health.checks.database = 'error';
    health.checks.databaseError = {
      message: errorMessage,
    };
  }

  try {
    const stats = await Promise.all([
      fs.stat(UPLOAD_DIR).catch(() => null),
      fs.stat(PROCESSED_DIR).catch(() => null),
      fs.stat(VIDEO_DIR).catch(() => null),
    ]);
    health.checks.disk = stats.every((stat) => stat !== null) ? 'ok' : 'error';
  } catch {
    health.checks.disk = 'error';
  }

  try {
    const sentinelPath = path.join(PROCESSED_DIR, SENTINEL_PROCESSED_FILE);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SENTINEL_READ_TIMEOUT_MS);
    try {
      const buffer = await fs.readFile(sentinelPath, { signal: controller.signal });
      if (buffer.length === 0) {
        health.checks.processedFile = 'error';
        health.checks.processedFileError = {
          message: 'Sentinel file is empty',
          path: SENTINEL_PROCESSED_FILE,
        };
      } else {
        health.checks.processedFile = 'ok';
      }
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (error) {
    const e = error as NodeJS.ErrnoException;
    health.checks.processedFile = 'error';
    health.checks.processedFileError = {
      message: e?.message || 'Unknown error',
      code: e?.code,
      path: SENTINEL_PROCESSED_FILE,
    };
  }

  const allChecksOk = Object.values(health.checks).every((check) => check === 'ok');
  return { health, statusCode: allChecksOk ? 200 : 503 };
}

function buildMetricsResponse() {
  const lines: string[] = [];
  const memory = process.memoryUsage();
  const imageLimiterStats = imageLimiter.getStats();
  const videoLimiterStats = videoStreamLimiter.getStats();
  const imageQueueStats = imageQueue.getStats();
  const videoQueueStats = videoQueue.getStats();

  lines.push('# HELP image_service_uptime_seconds Process uptime in seconds.');
  lines.push('# TYPE image_service_uptime_seconds gauge');
  lines.push(`image_service_uptime_seconds ${process.uptime()}`);

  lines.push('# HELP image_service_memory_bytes Node.js memory usage by type.');
  lines.push('# TYPE image_service_memory_bytes gauge');
  for (const [type, value] of Object.entries(memory)) {
    lines.push(`image_service_memory_bytes{type="${escapePrometheusLabel(type)}"} ${value}`);
  }

  lines.push('# HELP image_service_event_loop_delay_seconds Event loop delay in seconds.');
  lines.push('# TYPE image_service_event_loop_delay_seconds gauge');
  lines.push(`image_service_event_loop_delay_seconds{stat="mean"} ${eventLoopDelay.mean / 1e9}`);
  lines.push(`image_service_event_loop_delay_seconds{stat="max"} ${eventLoopDelay.max / 1e9}`);
  lines.push(`image_service_event_loop_delay_seconds{stat="p99"} ${eventLoopDelay.percentile(99) / 1e9}`);

  lines.push('# HELP image_service_limiter_requests Active and queued static asset requests.');
  lines.push('# TYPE image_service_limiter_requests gauge');
  lines.push(`image_service_limiter_requests{limiter="processed",state="active"} ${imageLimiterStats.active}`);
  lines.push(`image_service_limiter_requests{limiter="processed",state="queued"} ${imageLimiterStats.queued}`);
  lines.push(`image_service_limiter_requests{limiter="processed",state="max_concurrent"} ${imageLimiterStats.maxConcurrent}`);
  lines.push(`image_service_limiter_requests{limiter="processed",state="max_queued"} ${imageLimiterStats.maxQueued}`);
  lines.push(`image_service_limiter_requests{limiter="video",state="active"} ${videoLimiterStats.active}`);
  lines.push(`image_service_limiter_requests{limiter="video",state="queued"} ${videoLimiterStats.queued}`);
  lines.push(`image_service_limiter_requests{limiter="video",state="max_concurrent"} ${videoLimiterStats.maxConcurrent}`);
  lines.push(`image_service_limiter_requests{limiter="video",state="max_queued"} ${videoLimiterStats.maxQueued}`);

  lines.push('# HELP image_service_processing_queue Jobs in the upload processing queue.');
  lines.push('# TYPE image_service_processing_queue gauge');
  for (const stats of [imageQueueStats, videoQueueStats]) {
    lines.push(`image_service_processing_queue{queue="${escapePrometheusLabel(stats.name)}",state="active"} ${stats.active}`);
    lines.push(`image_service_processing_queue{queue="${escapePrometheusLabel(stats.name)}",state="queued"} ${stats.queued}`);
    lines.push(`image_service_processing_queue{queue="${escapePrometheusLabel(stats.name)}",state="max_concurrent"} ${stats.maxConcurrent}`);
  }

  lines.push('# HELP image_service_http_requests_total Total HTTP responses by method, route, and status.');
  lines.push('# TYPE image_service_http_requests_total counter');
  lines.push('# HELP image_service_http_request_duration_ms_total Total HTTP response duration by method, route, and status.');
  lines.push('# TYPE image_service_http_request_duration_ms_total counter');
  for (const [key, value] of requestMetrics.entries()) {
    const [method, route, status] = key.split(' ');
    const labels = `method="${escapePrometheusLabel(method)}",route="${escapePrometheusLabel(route)}",status="${escapePrometheusLabel(status)}"`;
    lines.push(`image_service_http_requests_total{${labels}} ${value.count}`);
    lines.push(`image_service_http_request_duration_ms_total{${labels}} ${value.durationMs}`);
  }

  return `${lines.join('\n')}\n`;
}

// Ensure directories exist on startup
async function ensureDirectories() {
  try {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.mkdir(PROCESSED_DIR, { recursive: true });
    await fs.mkdir(VIDEO_DIR, { recursive: true });
  } catch (error) {
    console.error('[Image Service] Failed to create directories:', error);
    throw error;
  }
}

// Parse and normalize allowed origins
const allowedOriginsRaw =
  process.env.ALLOWED_ORIGINS?.split(',').map((origin) => origin.trim()) || [
    'http://localhost:8080',
  ];

// Normalize origins (remove trailing slashes, ensure consistent format)
const allowedOrigins = allowedOriginsRaw.map((origin) => {
  // Remove trailing slash if present
  return origin.replace(/\/+$/, '');
});

// Log allowed origins on startup for debugging
console.log('[Image Service] CORS allowed origins:', allowedOrigins);

const corsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // Allow requests with no origin (same-origin, mobile apps, Postman, etc.)
    if (!origin) {
      return callback(null, true);
    }
    
    // Normalize the incoming origin (remove trailing slash)
    const normalizedOrigin = origin.replace(/\/+$/, '');
    
    // Check if origin is allowed (exact match or wildcard)
    if (allowedOrigins.includes('*') || allowedOrigins.includes(normalizedOrigin) || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn('[Image Service] CORS blocked origin:', {
        received: origin,
        normalized: normalizedOrigin,
        allowed: allowedOrigins,
      });
      callback(new Error(`Not allowed by CORS. Origin: ${origin}`));
    }
  },
  credentials: false,
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
  exposedHeaders: ['X-Image-Service-Instance'],
  maxAge: 86400, // 24 hours
};

app.use(cors(corsOptions));

app.use(express.json());

app.use((_req, res, next) => {
  res.setHeader('X-Image-Service-Instance', INSTANCE_ID);
  next();
});

app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    recordRequestMetric(req.method, normalizeMetricsPath(req), res.statusCode, durationMs);
  });
  next();
});

function authenticatePurgeRequest(req: express.Request, res: express.Response, next: express.NextFunction) {
  const apiKey = req.headers['x-api-key'] || req.body?.apiKey;
  const expectedKey = process.env.CACHE_PURGE_API_KEY;

  if (!expectedKey) {
    console.warn('[Image Service] CACHE_PURGE_API_KEY not set - maintenance endpoints disabled');
    return res.status(503).json({ error: 'Maintenance endpoints not configured' });
  }

  if (!apiKey || apiKey !== expectedKey) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  next();
}

type AuthenticatedUser =
  | {
      ok: true;
      userId: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

function getBearerToken(req: express.Request) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return null;
  }

  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

async function authenticateSupabaseUser(req: express.Request): Promise<AuthenticatedUser> {
  const token = getBearerToken(req);
  if (!token) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  const db = getClient();
  const { data, error } = await db.auth.getUser(token);
  const userId = data.user?.id;
  if (error || !userId) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }

  return { ok: true, userId };
}

type GalleryAccess =
  | {
      ok: true;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

async function canManageGallery(userId: string, galleryId: string): Promise<GalleryAccess> {
  const db = getClient();
  const { data: gallery, error: galleryError } = await db
    .from('galleries')
    .select('id, user_id')
    .eq('id', galleryId)
    .eq('is_deleted', false)
    .single();

  if (galleryError || !gallery) {
    return { ok: false, status: 404, error: 'Gallery not found' };
  }

  if (gallery.user_id === userId) {
    return { ok: true };
  }

  const { data: userRole } = await db
    .from('users')
    .select('role')
    .eq('id', userId)
    .single();

  if (userRole?.role === 'admin') {
    return { ok: true };
  }

  return { ok: false, status: 403, error: 'Forbidden' };
}

const SUPPORTED_MIMETYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/tiff',
  'image/tif',
  'image/avif',
  'image/heif',
  'image/heic',
  'image/heif-sequence',
  'image/heic-sequence',
  'image/x-heif',
  'image/x-heic',
  'image/svg+xml',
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
  'application/octet-stream',
  ...SUPPORTED_VIDEO_MIMETYPES,
];

type MulterLimitsWithFieldNestingDepth = NonNullable<
  NonNullable<Parameters<typeof multer>[0]>['limits']
> & {
  fieldNestingDepth: number;
};

const uploadLimits: MulterLimitsWithFieldNestingDepth = {
  fileSize: 500 * 1024 * 1024,
  fieldNestingDepth: 1,
};

const upload = multer({
  dest: UPLOAD_DIR,
  limits: uploadLimits,
  fileFilter: (req, file, cb) => {
    if (file.mimetype && SUPPORTED_MIMETYPES.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
      return;
    }

    const ext = file.originalname.toLowerCase().split('.').pop();
    const supportedExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tiff', 'tif', 'avif', 'heif', 'heic', 'heifs', 'heics', 'svg'];
    const videoExtensions = ['mp4', 'mov', 'webm', 'avi', 'mkv', 'm4v', 'wmv', 'flv', '3gp', 'mts', 'm2ts', 'ts', 'mpg', 'mpeg', 'ogv', 'vob', 'asf', 'f4v', '3g2', 'mxf', 'divx', 'rm', 'rmvb'];

    if (ext && (supportedExtensions.includes(ext) || videoExtensions.includes(ext) || RAW_EXTENSIONS.includes(ext as typeof RAW_EXTENSIONS[number]))) {
      cb(null, true);
      return;
    }

    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
      return;
    }

    cb(new Error(`Unsupported file type: ${file.mimetype}. Supported formats: JPG, PNG, GIF, WebP, BMP, TIFF, AVIF, HEIF/HEIC, SVG, RAW (CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, DNG), Video (MP4, MOV, WebM, AVI, MKV, M4V)`));
  },
});

app.get('/live', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'image-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: process.env.npm_package_version || '1.0.0',
  });
});

app.get('/metrics', (_req, res) => {
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(buildMetricsResponse());
});

async function readinessHandler(_req: express.Request, res: express.Response) {
  try {
    const { health, statusCode } = await buildReadinessHealth();
    res.status(statusCode).json(health);
  } catch (error) {
    res.status(503).json({
      status: 'error',
      service: 'image-service',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
}

app.get('/ready', readinessHandler);
app.get('/health', readinessHandler);

// Ensure CORS headers are set for upload endpoint (handles preflight)
app.options('/api/upload', cors(corsOptions));

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    const { gallery_id, user_id } = req.body;

    if (!gallery_id) {
      await fs.unlink(req.file.path);
      return res.status(400).json({ error: 'Missing gallery_id' });
    }

    // Resolve effective user_id — for anonymous uploads, look up gallery owner
    let effectiveUserId = user_id;
    if (!user_id) {
      const { getClient } = await import('./db-client');
      const db = getClient();
      const { data: gallery, error: galleryError } = await db
        .from('galleries')
        .select('user_id, allow_public_upload')
        .eq('id', gallery_id)
        .eq('is_deleted', false)
        .single();

      if (galleryError || !gallery) {
        await fs.unlink(req.file.path);
        return res.status(404).json({ error: 'Gallery not found' });
      }

      if (!gallery.allow_public_upload) {
        await fs.unlink(req.file.path);
        return res.status(403).json({ error: 'This gallery does not accept public uploads' });
      }

      effectiveUserId = gallery.user_id;
    }

    const filePath = req.file.path;
    const originalFilename = req.file.originalname;
    const mimeType = req.file.mimetype;
    const isVideo = isVideoFile(originalFilename, mimeType);

    const queue = isVideo ? videoQueue : imageQueue;

    const record = await queue.enqueue(async () => {
      if (isVideo) {
        const result = await processVideo(filePath, originalFilename, VIDEO_DIR);
        return createVideoRecord({
          gallery_id,
          user_id: effectiveUserId,
          original_filename: originalFilename,
          storage_path: result.original_path,
          video_path: result.video_path,
          thumbnail_path: result.thumbnail_path,
          width: result.width,
          height: result.height,
          file_size: result.file_size,
          mime_type: mimeType,
          duration: result.duration,
        });
      } else {
        const result = await processImage(filePath, originalFilename, UPLOAD_DIR, PROCESSED_DIR);
        return createPhotoRecord({
          gallery_id,
          user_id: effectiveUserId,
          original_filename: originalFilename,
          storage_path: result.original_path,
          webp_path: result.webp_path,
          thumbnail_path: result.thumbnail_path,
          width: result.width,
          height: result.height,
          file_size: result.file_size,
          mime_type: mimeType,
          metadata: {
            image_processing_spec_version: IMAGE_PROCESSING_SPEC_VERSION,
          },
        });
      }
    });

    res.json({ success: true, photo: record });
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

app.get('/api/upload/status', (_req, res) => {
  res.json({
    imageQueue: imageQueue.getStats(),
    videoQueue: videoQueue.getStats(),
  });
});

function parseReprocessLimit(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    return undefined;
  }
  return Math.min(value, 10_000);
}

function getRouteParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

app.post('/api/galleries/:galleryId/reprocess', async (req, res) => {
  try {
    const galleryId = getRouteParam(req.params.galleryId);
    if (!galleryId) {
      return res.status(400).json({ error: 'Missing gallery ID' });
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(galleryId)) {
      return res.status(400).json({ error: 'Invalid gallery ID' });
    }

    const auth = await authenticateSupabaseUser(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const galleryAccess = await canManageGallery(auth.userId, galleryId);
    if (!galleryAccess.ok) {
      return res.status(galleryAccess.status).json({ error: galleryAccess.error });
    }

    const body = (req.body ?? {}) as { force?: unknown; limit?: unknown };
    const result = await reprocessJobs.start(galleryId, {
      force: body.force === true,
      limit: parseReprocessLimit(body.limit),
    });

    if (result.status === 'not_found') {
      return res.status(404).json({ error: 'Gallery not found' });
    }

    const statusUrl = `/api/reprocess/jobs/${result.job.id}`;
    if (result.status === 'conflict') {
      return res.status(409).json({
        error: 'A reprocess job is already running for this gallery',
        jobId: result.job.id,
        statusUrl,
        job: result.job,
      });
    }

    return res.status(202).json({
      success: true,
      jobId: result.job.id,
      statusUrl,
      job: result.job,
    });
  } catch (error) {
    console.error('[Reprocess] Failed to start gallery job:', error);
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to start reprocess job',
    });
  }
});

app.get('/api/reprocess/jobs/:jobId', async (req, res) => {
  const jobId = getRouteParam(req.params.jobId);
  if (!jobId) {
    return res.status(400).json({ error: 'Missing job ID' });
  }

  const auth = await authenticateSupabaseUser(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const job = reprocessJobs.get(jobId);
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }

  const galleryAccess = await canManageGallery(auth.userId, job.galleryId);
  if (!galleryAccess.ok) {
    return res.status(galleryAccess.status).json({ error: galleryAccess.error });
  }

  return res.json({
    success: true,
    jobId: job.id,
    job,
  });
});

function setProcessedAssetHeaders(
  res: express.Response,
  contentType: string,
  stats: { size: number; mtime: Date },
  etag: string
) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match, If-Modified-Since');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Timing-Allow-Origin', '*');
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', stats.size.toString());
  res.setHeader('Cache-Control', PROCESSED_ASSET_CACHE_CONTROL);
  res.setHeader('CDN-Cache-Control', PROCESSED_ASSET_CACHE_CONTROL);
  res.setHeader('Cloudflare-CDN-Cache-Control', PROCESSED_ASSET_CACHE_CONTROL);
  res.setHeader('Last-Modified', stats.mtime.toUTCString());
  res.setHeader('ETag', etag);
}

function isConditionalRequestFresh(req: express.Request, etag: string, mtime: Date) {
  const ifNoneMatch = req.headers['if-none-match'];
  if (typeof ifNoneMatch === 'string') {
    const etags = ifNoneMatch.split(',').map((value) => value.trim());
    if (etags.includes('*') || etags.includes(etag)) {
      return true;
    }
  }

  const ifModifiedSince = req.headers['if-modified-since'];
  if (typeof ifModifiedSince === 'string') {
    const since = Date.parse(ifModifiedSince);
    if (!Number.isNaN(since) && mtime.getTime() <= since) {
      return true;
    }
  }

  return false;
}

function isPathInsideDirectory(baseDir: string, targetPath: string) {
  const relativePath = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return Boolean(relativePath) && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
}

function parseSocialPreviewRequest(requestedFile: string) {
  if (!requestedFile.startsWith(SOCIAL_PREVIEW_PREFIX) || !requestedFile.endsWith('.jpg')) {
    return null;
  }

  const token = requestedFile.slice(SOCIAL_PREVIEW_PREFIX.length, -'.jpg'.length);
  if (!/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }

  let sourceFile: string;
  try {
    sourceFile = Buffer.from(token, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  if (!sourceFile || sourceFile.includes('\0') || path.isAbsolute(sourceFile)) {
    return null;
  }

  const sourcePath = path.resolve(PROCESSED_DIR, sourceFile);
  if (!isPathInsideDirectory(PROCESSED_DIR, sourcePath)) {
    return null;
  }

  return {
    token,
    sourcePath,
    previewPath: path.resolve(PROCESSED_DIR, SOCIAL_PREVIEW_PREFIX, `${token}.jpg`),
  };
}

async function getOrCreateSocialPreview(requestedFile: string) {
  const preview = parseSocialPreviewRequest(requestedFile);
  if (!preview) {
    return null;
  }

  let sourceStats;
  try {
    sourceStats = await fs.stat(preview.sourcePath);
  } catch {
    return null;
  }

  if (!sourceStats.isFile()) {
    return null;
  }

  try {
    const previewStats = await fs.stat(preview.previewPath);
    if (previewStats.isFile() && previewStats.mtimeMs >= sourceStats.mtimeMs) {
      return { path: preview.previewPath, stats: previewStats };
    }
  } catch {
    // Generate the preview below.
  }

  await fs.mkdir(path.dirname(preview.previewPath), { recursive: true });
  await sharp(preview.sourcePath)
    .rotate()
    .resize(SOCIAL_PREVIEW_WIDTH, SOCIAL_PREVIEW_HEIGHT, {
      fit: 'cover',
      position: 'attention',
    })
    .jpeg({
      quality: SOCIAL_PREVIEW_QUALITY,
      mozjpeg: true,
    })
    .toFile(preview.previewPath);

  const stats = await fs.stat(preview.previewPath);
  return { path: preview.previewPath, stats };
}

app.use('/processed', (req, _res, next) => {
  if (!seenCfRay && req.headers['cf-ray']) {
    seenCfRay = true;
    console.log('[Image Service] Cloudflare detected (Cf-Ray header present) - CDN caching active');
  }
  next();
});

app.use('/processed', imageLimiter.middleware);

app.use('/processed', async (req, res, next) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-None-Match, If-Modified-Since');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  }
  
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  try {
    // Express strips the mount path (`/processed`) from `req.path` when mounted with `app.use('/processed', ...)`.
    // So for a request like GET /processed/foo.webp, here `req.path` will be `/foo.webp`.
    let requestedFile = (req.path || '').replace(/^\/+/, '');
    
    if (!requestedFile) {
      return next();
    }
    
    try {
      requestedFile = decodeURIComponent(requestedFile);
    } catch (decodeError) {
      try {
        requestedFile = decodeURI(requestedFile);
      } catch {
        console.warn('[Image Service] Failed to decode file path:', {
          original: req.path,
          reqUrl: req.url,
          requestedFile,
          error: decodeError instanceof Error ? decodeError.message : 'Unknown',
        });
      }
    }

    const filePath = path.join(PROCESSED_DIR, requestedFile);
    const resolvedPath = path.resolve(filePath);
    const resolvedDir = path.resolve(PROCESSED_DIR);
    if (!resolvedPath.startsWith(resolvedDir)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const socialPreview = await getOrCreateSocialPreview(requestedFile);
    if (socialPreview) {
      const etag = `"${socialPreview.stats.mtime.getTime()}-${socialPreview.stats.size}"`;
      setProcessedAssetHeaders(res, 'image/jpeg', socialPreview.stats, etag);

      if (isConditionalRequestFresh(req, etag, socialPreview.stats.mtime)) {
        return res.status(304).end();
      }

      return res.sendFile(socialPreview.path);
    }

    let stats;
    let actualPath = resolvedPath;
    try {
      stats = await fs.stat(resolvedPath);
      if (!stats.isFile()) {
        return res.status(404).json({ error: 'Not a file' });
      }
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      const code = e?.code;

      // On Raspberry Pi external drives mounted via FUSE/NTFS (e.g., `fuseblk`),
      // permission issues can present as EACCES/EPERM even though the file exists.
      if (code === 'EACCES' || code === 'EPERM') {
        return res.status(403).json({
          error: 'Permission denied',
          code,
          path: req.path,
          requestedFile,
          resolvedPath,
          processedDir: PROCESSED_DIR,
          hint:
            'The processed directory appears to be unreadable by the container. ' +
            'If you are using an NTFS/FUSE-mounted external drive on Raspberry Pi, mount it with options that allow Docker (uid/gid/umask and allow_other), ' +
            'or move storage to an ext4 drive/mount point without spaces.',
        });
      }

      // Handle ENOENT - file not found, possibly due to encoding mismatch
      // This can happen on NTFS when filenames contain invalid UTF-8 characters
      if (code === 'ENOENT' || code === 'ENOTDIR') {
        // Try to find the file by listing directory and matching by pattern
        // Extract fileId from requestedFile (format: {fileId}-{baseName}-{hash}.webp)
        const fileIdMatch = requestedFile.match(/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/);
        if (fileIdMatch) {
          const fileId = fileIdMatch[1];
          try {
            // List files in processed directory and find matching fileId
            const files = await fs.readdir(PROCESSED_DIR);
            const matchingFile = files.find(f => f.startsWith(fileId) && f.endsWith(path.extname(requestedFile)));
            
            if (matchingFile) {
              // Found file with matching fileId, use it instead
              actualPath = path.resolve(PROCESSED_DIR, matchingFile);
              stats = await fs.stat(actualPath);
              if (!stats.isFile()) {
                return res.status(404).json({ error: 'Not a file' });
              }
              console.warn('[Image Service] Found file by fileId due to encoding mismatch:', {
                requested: requestedFile,
                found: matchingFile,
                hint: 'Filename contains invalid UTF-8 characters. Consider re-uploading with sanitized filename.',
              });
            } else {
              return res.status(404).json({
                error: 'File not found',
                code,
                path: req.path,
                requestedFile,
                resolvedPath,
                processedDir: PROCESSED_DIR,
                resolvedProcessedDir: path.resolve(PROCESSED_DIR),
                hint: 'File not found even after searching by fileId. The file may have been deleted or the filename encoding is corrupted.',
              });
            }
          } catch {
            // If we can't list directory, return original error
            return res.status(404).json({
              error: 'File not found',
              code,
              path: req.path,
              requestedFile,
              resolvedPath,
              processedDir: PROCESSED_DIR,
              resolvedProcessedDir: path.resolve(PROCESSED_DIR),
              details: e?.message || 'Unknown error',
            });
          }
        } else {
          // No fileId in filename, can't search by pattern
          return res.status(404).json({
            error: 'File not found',
            code,
            path: req.path,
            requestedFile,
            resolvedPath,
            processedDir: PROCESSED_DIR,
            resolvedProcessedDir: path.resolve(PROCESSED_DIR),
          });
        }
      } else {
        return res.status(500).json({
          error: 'Failed to access file',
          code: code || 'UNKNOWN',
          path: req.path,
          requestedFile,
          resolvedPath,
          processedDir: PROCESSED_DIR,
          details: e?.message || 'Unknown error',
        });
      }
    }
    const ext = path.extname(actualPath).toLowerCase();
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
    const etag = `"${stats.mtime.getTime()}-${stats.size}"`;

    setProcessedAssetHeaders(res, contentType, stats, etag);

    if (isConditionalRequestFresh(req, etag, stats.mtime)) {
      return res.status(304).end();
    }
    
    res.sendFile(actualPath);
  } catch (error) {
    console.error('[Image Service] Error serving file:', error instanceof Error ? error.message : error);
    res.status(500).json({
      error: 'Internal server error',
    });
  }
});

// Video serving with HTTP Range support for streaming.
// Thumbnails (.webp) under /videos share the image limiter; actual video
// streams (.mp4/.webm/...) use a smaller dedicated limiter so long-lived
// streaming responses cannot starve thumbnail requests.
app.use('/videos', (req, res, next) => {
  if (req.method === 'OPTIONS') return next();
  const ext = path.extname(req.path || '').toLowerCase();
  if (ext === '.webp') {
    return imageLimiter.middleware(req, res, next);
  }
  return videoStreamLimiter.middleware(req, res, next);
});

app.use('/videos', async (req, res, next) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range, If-None-Match, If-Modified-Since');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  try {
    let requestedFile = (req.path || '').replace(/^\/+/, '');
    if (!requestedFile) return next();

    try {
      requestedFile = decodeURIComponent(requestedFile);
    } catch {
      // Use as-is if decode fails
    }

    const filePath = path.join(VIDEO_DIR, requestedFile);
    const resolvedPath = path.resolve(filePath);
    const resolvedDir = path.resolve(VIDEO_DIR);
    if (!resolvedPath.startsWith(resolvedDir)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    let stats;
    try {
      stats = await fs.stat(resolvedPath);
      if (!stats.isFile()) return res.status(404).json({ error: 'Not a file' });
    } catch {
      return res.status(404).json({ error: 'File not found' });
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const videoContentTypes: Record<string, string> = {
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.avi': 'video/x-msvideo',
      '.mkv': 'video/x-matroska',
      '.webp': 'image/webp',
    };
    const contentType = videoContentTypes[ext] || 'video/mp4';

    // Thumbnails are webp images — serve without range logic
    if (ext === '.webp') {
      const etag = `"${stats.mtime.getTime()}-${stats.size}"`;
      setProcessedAssetHeaders(res, contentType, stats, etag);
      if (isConditionalRequestFresh(req, etag, stats.mtime)) {
        return res.status(304).end();
      }
      return res.sendFile(resolvedPath);
    }

    // Range request support for video streaming
    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stats.size - 1;
      const chunkSize = end - start + 1;

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stats.size}`);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', chunkSize.toString());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', PROCESSED_ASSET_CACHE_CONTROL);
      res.status(206);

      const { createReadStream } = await import('fs');
      const stream = createReadStream(resolvedPath, { start, end });
      stream.pipe(res);
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', stats.size.toString());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', PROCESSED_ASSET_CACHE_CONTROL);
      res.sendFile(resolvedPath);
    }
  } catch (error) {
    console.error('[Video Service] Error serving file:', error instanceof Error ? error.message : error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete processed + video files for a list of relative paths.
// Never touches UPLOAD_DIR — originals are retained.
app.delete('/api/files', authenticatePurgeRequest, async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      processedPaths?: unknown;
      videoPaths?: unknown;
    };

    const processedPaths = Array.isArray(body.processedPaths)
      ? body.processedPaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
      : [];
    const videoPaths = Array.isArray(body.videoPaths)
      ? body.videoPaths.filter((p): p is string => typeof p === 'string' && p.length > 0)
      : [];

    if (processedPaths.length === 0 && videoPaths.length === 0) {
      return res.status(400).json({ error: 'No paths provided' });
    }

    type Result = { path: string; dir: 'processed' | 'videos'; deleted: boolean; error?: string };
    const results: Result[] = [];

    async function deleteFrom(baseDir: string, label: 'processed' | 'videos', relPath: string) {
      const resolvedDir = path.resolve(baseDir);
      const resolved = path.resolve(path.join(baseDir, relPath));
      if (!resolved.startsWith(resolvedDir + path.sep) && resolved !== resolvedDir) {
        results.push({ path: relPath, dir: label, deleted: false, error: 'Path outside allowed directory' });
        return;
      }
      try {
        await fs.unlink(resolved);
        results.push({ path: relPath, dir: label, deleted: true });
      } catch (err) {
        const e = err as NodeJS.ErrnoException;
        // ENOENT is fine — the file is already gone, which is the desired end state.
        if (e?.code === 'ENOENT') {
          results.push({ path: relPath, dir: label, deleted: true });
          return;
        }
        results.push({ path: relPath, dir: label, deleted: false, error: e?.message || 'Unknown error' });
      }
    }

    for (const p of processedPaths) {
      await deleteFrom(PROCESSED_DIR, 'processed', p);
    }
    for (const p of videoPaths) {
      await deleteFrom(VIDEO_DIR, 'videos', p);
    }

    const allOk = results.every((r) => r.deleted);
    res.status(allOk ? 200 : 207).json({ success: allOk, results });
  } catch (error) {
    console.error('[Image Service] File delete error:', error);
    res.status(500).json({
      error: 'Failed to delete files',
      details: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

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

    if (cloudflareZoneId && cloudflareApiToken && cdnUrl) {
      try {
        const purgeUrls: string[] = [];

        if (purgeAll) {
          const cdnBase = new URL(cdnUrl).origin;
          purgeUrls.push(`${cdnBase}/processed/*`);
        } else if (Array.isArray(paths)) {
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
      try {
        if (purgeAll) {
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

process.on('unhandledRejection', (reason, promise) => {
  console.error('[Image Service] Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('[Image Service] Uncaught Exception:', error);
  process.exit(1);
});
ensureDirectories()
  .then(() => {
    const server = app.listen(PORT, '0.0.0.0', () => {
      console.log(`[Image Service] Server started on port ${PORT}`);
      console.log(`[Image Service] Concurrency limiter: max_concurrent=${MAX_CONCURRENT}, max_queued=${MAX_QUEUED}, timeout=${QUEUE_TIMEOUT_MS}ms`);
      console.log(`[Image Service] Video stream limiter: max_concurrent=${MAX_CONCURRENT_VIDEO_STREAMS}, max_queued=${MAX_QUEUED_VIDEO_STREAMS}, timeout=${VIDEO_QUEUE_TIMEOUT_MS}ms`);
      console.log(`[Image Service] Processing queues: images=${MAX_CONCURRENT_IMAGE_PROCESSING}, videos=${MAX_CONCURRENT_VIDEO_PROCESSING}`);

      if (process.env.NODE_ENV === 'production') {
        setTimeout(() => {
          if (!seenCfRay) {
            console.warn(
              '[Image Service] WARNING: No Cf-Ray header detected after startup. ' +
              'Requests may be hitting the origin directly without CDN caching. ' +
              'Ensure NEXT_PUBLIC_CDN_URL is set and traffic routes through Cloudflare.'
            );
          }
        }, 60_000);
      }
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
