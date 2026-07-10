type PhotoPaths = {
  webp_path?: string | null;
  thumbnail_path?: string | null;
  video_path?: string | null;
  mime_type?: string | null;
  media_type?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type MediaAssets = {
  processedPaths: string[];
  videoPaths: string[];
  cdnUrls: string[];
};

/**
 * Collect on-disk derivative paths for a set of photos/videos, plus the absolute URLs
 * that should be purged from the CDN. Originals in the uploads directory are not
 * included — delete flows intentionally keep them.
 */
export function collectMediaAssets(
  photos: PhotoPaths[],
  opts: { imageServiceUrl: string; cdnUrl?: string | null },
): MediaAssets {
  const processedPaths = new Set<string>();
  const videoPaths = new Set<string>();
  const cdnUrls = new Set<string>();

  const base = opts.cdnUrl || opts.imageServiceUrl;

  for (const photo of photos) {
    const metadataVideoPath =
      typeof photo.metadata?.video_path === 'string' ? photo.metadata.video_path : null;
    const metadataMediaType =
      typeof photo.metadata?.media_type === 'string' ? photo.metadata.media_type : null;
    const videoPath = photo.video_path || metadataVideoPath;
    const isVideo =
      photo.media_type === 'video' ||
      !!photo.mime_type?.startsWith('video/') ||
      metadataMediaType === 'video' ||
      !!videoPath;

    if (isVideo) {
      if (videoPath) {
        videoPaths.add(videoPath);
        cdnUrls.add(`${base}/videos/${videoPath}`);
      }
      if (photo.thumbnail_path) {
        videoPaths.add(photo.thumbnail_path);
        cdnUrls.add(`${base}/videos/${photo.thumbnail_path}`);
      }
    } else {
      if (photo.webp_path) {
        processedPaths.add(photo.webp_path);
        cdnUrls.add(`${base}/processed/${photo.webp_path}`);
      }
      if (photo.thumbnail_path) {
        processedPaths.add(photo.thumbnail_path);
        cdnUrls.add(`${base}/processed/${photo.thumbnail_path}`);
      }
    }
  }

  return {
    processedPaths: [...processedPaths],
    videoPaths: [...videoPaths],
    cdnUrls: [...cdnUrls],
  };
}

/**
 * Best-effort CDN purge + on-disk file delete for the given media derivatives.
 * Originals in `uploads/` are never touched. Failures are logged and swallowed
 * so caller flows (soft-delete) are not rolled back on purge/unlink errors.
 */
export async function purgeAndDeleteAssets(assets: MediaAssets): Promise<void> {
  const apiKey = process.env.CACHE_PURGE_API_KEY || process.env.IMAGE_SERVICE_API_KEY;
  const imageServiceUrl =
    process.env.IMAGE_SERVICE_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL ||
    'http://localhost:8081';

  if (!apiKey) {
    console.warn('[delete] CACHE_PURGE_API_KEY not set — skipping CDN purge + file delete');
    return;
  }

  if (assets.processedPaths.length === 0 && assets.videoPaths.length === 0) {
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-API-Key': apiKey,
  };

  // Purge CDN first so stale cached responses don't race the file delete.
  if (assets.cdnUrls.length > 0) {
    try {
      const res = await fetch(`${imageServiceUrl}/api/cache/purge`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ paths: assets.cdnUrls }),
      });
      if (!res.ok) {
        console.error('[delete] CDN purge failed', res.status, await res.text().catch(() => ''));
      }
    } catch (error) {
      console.error('[delete] CDN purge error:', error);
    }
  }

  try {
    const res = await fetch(`${imageServiceUrl}/api/files`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({
        processedPaths: assets.processedPaths,
        videoPaths: assets.videoPaths,
      }),
    });
    if (!res.ok) {
      console.error('[delete] file unlink failed', res.status, await res.text().catch(() => ''));
    }
  } catch (error) {
    console.error('[delete] file unlink error:', error);
  }
}
