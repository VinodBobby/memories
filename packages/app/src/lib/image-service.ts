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

export type ImageServiceMaintenanceConfig =
  | {
      ok: true;
      apiKey: string;
      imageServiceUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

export type ImageServiceServerUrlConfig =
  | {
      ok: true;
      imageServiceUrl: string;
    }
  | {
      ok: false;
      error: string;
    };

type ImageServiceServerUrlOptions = {
  allowPublicUrl?: boolean;
};

export function getImageServiceRequestHeaders(
  headers: HeadersInit = {},
): HeadersInit {
  const cloudflareAccessClientId = process.env.CLOUDFLARE_ACCESS_CLIENT_ID;
  const cloudflareAccessClientSecret = process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET;

  if (!cloudflareAccessClientId || !cloudflareAccessClientSecret) {
    return headers;
  }

  return {
    ...headers,
    'CF-Access-Client-Id': cloudflareAccessClientId,
    'CF-Access-Client-Secret': cloudflareAccessClientSecret,
  };
}

function isLocalImageServiceUrl(value: string) {
  try {
    const url = new URL(value);
    return ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function getImageServiceServerUrl(
  options: ImageServiceServerUrlOptions = {},
): ImageServiceServerUrlConfig {
  const configuredPublicUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL;
  const publicUrl = configuredPublicUrl || 'http://localhost:8081';
  const internalUrl = process.env.IMAGE_SERVICE_INTERNAL_URL;
  const canUsePublicUrl =
    options.allowPublicUrl === true || process.env.NODE_ENV !== 'production' || isLocalImageServiceUrl(publicUrl);
  const imageServiceUrl = internalUrl || (canUsePublicUrl ? publicUrl : null);

  if (process.env.NODE_ENV === 'production' && imageServiceUrl && isLocalImageServiceUrl(imageServiceUrl)) {
    return {
      ok: false,
      error:
        'Image service URL is configured as localhost, which is not reachable from Vercel. Set IMAGE_SERVICE_INTERNAL_URL or NEXT_PUBLIC_IMAGE_SERVICE_URL to the deployed image-service URL.',
    };
  }

  if (process.env.NODE_ENV === 'production' && !internalUrl && !configuredPublicUrl) {
    return {
      ok: false,
      error:
        'Image service URL is not configured. Set IMAGE_SERVICE_INTERNAL_URL or NEXT_PUBLIC_IMAGE_SERVICE_URL to the deployed image-service URL.',
    };
  }

  if (!imageServiceUrl) {
    return {
      ok: false,
      error:
        'IMAGE_SERVICE_INTERNAL_URL is required for maintenance actions when the public image-service URL is behind Cloudflare',
    };
  }

  return {
    ok: true,
    imageServiceUrl: imageServiceUrl.replace(/\/+$/, ''),
  };
}

export function getImageServiceMaintenanceConfig(): ImageServiceMaintenanceConfig {
  const apiKey = process.env.CACHE_PURGE_API_KEY || process.env.IMAGE_SERVICE_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error: 'Image service maintenance key is not configured',
    };
  }

  const urlConfig = getImageServiceServerUrl();
  if (!urlConfig.ok) {
    return urlConfig;
  }

  return {
    ok: true,
    apiKey,
    imageServiceUrl: urlConfig.imageServiceUrl,
  };
}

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
  const config = getImageServiceMaintenanceConfig();

  if (!config.ok) {
    console.warn(`[delete] ${config.error} — skipping CDN purge + file delete`);
    return;
  }

  if (assets.processedPaths.length === 0 && assets.videoPaths.length === 0) {
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    'X-API-Key': config.apiKey,
  };

  // Purge CDN first so stale cached responses don't race the file delete.
  if (assets.cdnUrls.length > 0) {
    try {
      const res = await fetch(`${config.imageServiceUrl}/api/cache/purge`, {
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
    const res = await fetch(`${config.imageServiceUrl}/api/files`, {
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
