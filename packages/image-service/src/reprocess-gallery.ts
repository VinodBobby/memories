import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { generateImageDerivatives, IMAGE_PROCESSING_SPEC_VERSION } from './image-processor';
import { generateVideoThumbnail, VIDEO_THUMBNAIL_SPEC_VERSION } from './video-processor';
import { getClient } from './db-client';
import { ProcessingQueue } from './processing-queue';

type ReprocessJobStatus = 'queued' | 'running' | 'completed' | 'failed';

type ReprocessJobError = {
  photoId?: string;
  message: string;
};

export type ReprocessJobSnapshot = {
  id: string;
  galleryId: string;
  status: ReprocessJobStatus;
  force: boolean;
  total: number;
  processed: number;
  skipped: number;
  failed: number;
  errors: ReprocessJobError[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  finishedAt?: string;
};

type ReprocessJob = ReprocessJobSnapshot & {
  limit?: number;
};

type ReprocessPhotoRecord = {
  id: string;
  gallery_id: string;
  original_filename: string;
  storage_path: string | null;
  webp_path: string | null;
  thumbnail_path: string | null;
  width: number | null;
  height: number | null;
  file_size: number | null;
  mime_type: string | null;
  metadata: Record<string, unknown> | null;
};

type ReprocessJobManagerOptions = {
  processedDir: string;
  videoDir: string;
  imageQueue: ProcessingQueue;
  videoQueue: ProcessingQueue;
  batchSize?: number;
  retentionMs?: number;
  maxJobs?: number;
};

const DEFAULT_BATCH_SIZE = 50;
const DEFAULT_RETENTION_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_JOBS = 50;
const MAX_STORED_ERRORS = 25;

function nowIso() {
  return new Date().toISOString();
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isVideoRecord(photo: ReprocessPhotoRecord) {
  return (
    photo.mime_type?.startsWith('video/') ||
    photo.metadata?.media_type === 'video' ||
    typeof photo.metadata?.video_path === 'string'
  );
}

function getSpecVersion(metadata: Record<string, unknown> | null) {
  const value = metadata?.image_processing_spec_version;
  return typeof value === 'number' ? value : 0;
}

function getVideoThumbnailSpecVersion(metadata: Record<string, unknown> | null) {
  const value = metadata?.video_thumbnail_spec_version;
  return typeof value === 'number' ? value : 0;
}

function isPathInsideDirectory(baseDir: string, targetPath: string) {
  const relativePath = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return Boolean(relativePath) && !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
}

function snapshotJob(job: ReprocessJob): ReprocessJobSnapshot {
  return {
    id: job.id,
    galleryId: job.galleryId,
    status: job.status,
    force: job.force,
    total: job.total,
    processed: job.processed,
    skipped: job.skipped,
    failed: job.failed,
    errors: [...job.errors],
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
  };
}

function markUpdated(job: ReprocessJob) {
  job.updatedAt = nowIso();
}

function addJobError(job: ReprocessJob, message: string, photoId?: string) {
  if (job.errors.length < MAX_STORED_ERRORS) {
    job.errors.push({ photoId, message });
  }
  markUpdated(job);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown error';
}

async function deleteFileInDirectory(baseDir: string, relPath: string) {
  const resolved = path.resolve(path.join(baseDir, relPath));
  if (!isPathInsideDirectory(baseDir, resolved)) {
    throw new Error(`Refusing to delete path outside base directory: ${relPath}`);
  }

  try {
    await fs.unlink(resolved);
  } catch (error) {
    const e = error as NodeJS.ErrnoException;
    if (e?.code !== 'ENOENT') {
      throw error;
    }
  }
}

async function purgeCloudflarePaths(paths: Array<{ basePath: 'processed' | 'videos'; filePath: string }>) {
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL || process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL;
  const cloudflareZoneId = process.env.CLOUDFLARE_ZONE_ID;
  const cloudflareApiToken = process.env.CLOUDFLARE_API_TOKEN;

  if (!cdnUrl || !cloudflareZoneId || !cloudflareApiToken || paths.length === 0) {
    return;
  }

  const purgeUrls = paths.map(({ basePath, filePath }) => `${cdnUrl}/${basePath}/${filePath}`);
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/zones/${cloudflareZoneId}/purge_cache`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cloudflareApiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ files: purgeUrls }),
    }
  );

  const data = (await response.json()) as { success?: boolean; errors?: unknown[] };
  if (!response.ok || !data.success) {
    throw new Error(`Cloudflare purge failed: ${JSON.stringify(data.errors || data)}`);
  }
}

export function createReprocessJobManager({
  processedDir,
  videoDir,
  imageQueue,
  videoQueue,
  batchSize = DEFAULT_BATCH_SIZE,
  retentionMs = DEFAULT_RETENTION_MS,
  maxJobs = DEFAULT_MAX_JOBS,
}: ReprocessJobManagerOptions) {
  const jobs = new Map<string, ReprocessJob>();
  const activeGalleryJobs = new Map<string, string>();

  function cleanupJobs() {
    const cutoff = Date.now() - retentionMs;
    for (const [jobId, job] of jobs) {
      if (
        job.finishedAt &&
        Date.parse(job.finishedAt) < cutoff &&
        (job.status === 'completed' || job.status === 'failed')
      ) {
        jobs.delete(jobId);
      }
    }

    if (jobs.size <= maxJobs) {
      return;
    }

    const removableJobs = [...jobs.values()]
      .filter((job) => job.status === 'completed' || job.status === 'failed')
      .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));

    for (const job of removableJobs) {
      if (jobs.size <= maxJobs) {
        break;
      }
      jobs.delete(job.id);
    }
  }

  async function reprocessPhoto(job: ReprocessJob, photo: ReprocessPhotoRecord) {
    if (!photo.storage_path) {
      job.failed++;
      addJobError(job, 'Original image path is missing', photo.id);
      return;
    }

    if (isVideoRecord(photo)) {
      if (!job.force && getVideoThumbnailSpecVersion(photo.metadata) >= VIDEO_THUMBNAIL_SPEC_VERSION) {
        job.skipped++;
        markUpdated(job);
        return;
      }

      try {
        const sourcePath = path.resolve(path.join(videoDir, photo.storage_path));
        if (!isPathInsideDirectory(videoDir, sourcePath)) {
          throw new Error('Original video path is outside video directory');
        }

        const sourceStats = await fs.stat(sourcePath);
        if (!sourceStats.isFile()) {
          throw new Error('Original video path is not a file');
        }

        const result = await videoQueue.enqueue(() =>
          generateVideoThumbnail(sourcePath, photo.original_filename, videoDir)
        );

        const previousThumbnailPath = photo.thumbnail_path;
        const metadata = {
          ...(isPlainRecord(photo.metadata) ? photo.metadata : {}),
          video_thumbnail_spec_version: VIDEO_THUMBNAIL_SPEC_VERSION,
          video_thumbnail_reprocessed_at: nowIso(),
        };

        const db = getClient();
        const { data: updatedPhoto, error } = await db
          .from('photos')
          .update({
            thumbnail_path: result.thumbnail_path,
            metadata,
          })
          .eq('id', photo.id)
          .eq('gallery_id', job.galleryId)
          .eq('is_deleted', false)
          .select('id')
          .single();

        if (error || !updatedPhoto) {
          await deleteFileInDirectory(videoDir, result.thumbnail_path).catch(() => {});
          throw new Error(error?.message || 'Video thumbnail was not updated');
        }

        if (previousThumbnailPath && previousThumbnailPath !== result.thumbnail_path) {
          await purgeCloudflarePaths([{ basePath: 'videos', filePath: previousThumbnailPath }]).catch((error) => {
            console.error('[Reprocess] CDN purge failed:', getErrorMessage(error));
          });
          await deleteFileInDirectory(videoDir, previousThumbnailPath).catch(() => {});
        }

        job.processed++;
        markUpdated(job);
      } catch (error) {
        job.failed++;
        addJobError(job, getErrorMessage(error), photo.id);
      }
      return;
    }

    if (!job.force && getSpecVersion(photo.metadata) >= IMAGE_PROCESSING_SPEC_VERSION) {
      job.skipped++;
      markUpdated(job);
      return;
    }

    try {
      const sourcePath = path.resolve(path.join(processedDir, photo.storage_path));
      if (!isPathInsideDirectory(processedDir, sourcePath)) {
        throw new Error('Original image path is outside processed directory');
      }

      const sourceStats = await fs.stat(sourcePath);
      if (!sourceStats.isFile()) {
        throw new Error('Original image path is not a file');
      }

      const result = await imageQueue.enqueue(() =>
        generateImageDerivatives(sourcePath, photo.original_filename, processedDir)
      );

      const previousPaths = [...new Set([photo.webp_path, photo.thumbnail_path])]
        .filter((filePath): filePath is string => Boolean(filePath))
        .filter((filePath) => filePath !== result.webp_path && filePath !== result.thumbnail_path);

      const metadata = {
        ...(isPlainRecord(photo.metadata) ? photo.metadata : {}),
        image_processing_spec_version: IMAGE_PROCESSING_SPEC_VERSION,
        image_reprocessed_at: nowIso(),
      };

      const db = getClient();
      const { data: updatedPhoto, error } = await db
        .from('photos')
        .update({
          webp_path: result.webp_path,
          thumbnail_path: result.thumbnail_path,
          width: result.width,
          height: result.height,
          file_size: result.file_size,
          metadata,
        })
        .eq('id', photo.id)
        .eq('gallery_id', job.galleryId)
        .eq('is_deleted', false)
        .select('id')
        .single();

      if (error || !updatedPhoto) {
        await Promise.allSettled([
          deleteFileInDirectory(processedDir, result.webp_path),
          deleteFileInDirectory(processedDir, result.thumbnail_path),
        ]);
        throw new Error(error?.message || 'Photo was not updated');
      }

      if (previousPaths.length > 0) {
        await purgeCloudflarePaths(previousPaths.map((filePath) => ({ basePath: 'processed' as const, filePath }))).catch((error) => {
          console.error('[Reprocess] CDN purge failed:', getErrorMessage(error));
        });
        await Promise.allSettled(previousPaths.map((filePath) => deleteFileInDirectory(processedDir, filePath)));
      }

      job.processed++;
      markUpdated(job);
    } catch (error) {
      job.failed++;
      addJobError(job, getErrorMessage(error), photo.id);
    }
  }

  async function runJob(job: ReprocessJob) {
    const db = getClient();
    job.status = 'running';
    job.startedAt = nowIso();
    markUpdated(job);

    try {
      let offset = 0;

      while (job.limit === undefined || offset < job.limit) {
        const currentBatchSize =
          job.limit === undefined ? batchSize : Math.min(batchSize, job.limit - offset);
        if (currentBatchSize <= 0) {
          break;
        }

        const { data, error, count } = await db
          .from('photos')
          .select(
            'id, gallery_id, original_filename, storage_path, webp_path, thumbnail_path, width, height, file_size, mime_type, metadata',
            { count: 'exact' }
          )
          .eq('gallery_id', job.galleryId)
          .eq('is_deleted', false)
          .order('created_at', { ascending: true })
          .range(offset, offset + currentBatchSize - 1);

        if (error) {
          throw new Error(error.message);
        }

        const photos = (data || []) as ReprocessPhotoRecord[];
        if (offset === 0) {
          job.total = job.limit === undefined ? count || photos.length : Math.min(count || photos.length, job.limit);
          markUpdated(job);
        }

        if (photos.length === 0) {
          break;
        }

        for (const photo of photos) {
          await reprocessPhoto(job, photo);
        }

        offset += photos.length;

        if (photos.length < currentBatchSize) {
          break;
        }
      }

      job.status = 'completed';
    } catch (error) {
      job.status = 'failed';
      addJobError(job, getErrorMessage(error));
    } finally {
      job.finishedAt = nowIso();
      activeGalleryJobs.delete(job.galleryId);
      markUpdated(job);
      cleanupJobs();
    }
  }

  return {
    async start(galleryId: string, options: { force?: boolean; limit?: number } = {}) {
      cleanupJobs();

      const activeJobId = activeGalleryJobs.get(galleryId);
      if (activeJobId) {
        const activeJob = jobs.get(activeJobId);
        if (activeJob && (activeJob.status === 'queued' || activeJob.status === 'running')) {
          return { status: 'conflict' as const, job: snapshotJob(activeJob) };
        }
      }

      const db = getClient();
      const { data: gallery, error } = await db
        .from('galleries')
        .select('id')
        .eq('id', galleryId)
        .eq('is_deleted', false)
        .single();

      if (error || !gallery) {
        return { status: 'not_found' as const };
      }

      const createdAt = nowIso();
      const job: ReprocessJob = {
        id: randomUUID(),
        galleryId,
        status: 'queued',
        force: options.force === true,
        limit: options.limit,
        total: 0,
        processed: 0,
        skipped: 0,
        failed: 0,
        errors: [],
        createdAt,
        updatedAt: createdAt,
      };

      jobs.set(job.id, job);
      activeGalleryJobs.set(galleryId, job.id);
      void runJob(job);

      return { status: 'started' as const, job: snapshotJob(job) };
    },

    get(jobId: string) {
      const job = jobs.get(jobId);
      return job ? snapshotJob(job) : null;
    },
  };
}
