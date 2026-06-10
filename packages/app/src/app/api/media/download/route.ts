import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createAuthServer } from '@/lib/auth/server';

const databaseSchema = process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';

type PhotoDownloadRow = {
  id: string;
  gallery_id: string;
  original_filename: string;
  storage_path: string;
  webp_path?: string | null;
  video_path?: string | null;
  mime_type?: string | null;
  media_type?: string | null;
  metadata?: Record<string, unknown> | null;
};

function createServiceRoleClient() {
  const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
  const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl || !serviceRoleKey) {
    return null;
  }

  return createClient(databaseUrl, serviceRoleKey, {
    db: {
      schema: databaseSchema,
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: {
        'Content-Profile': databaseSchema,
        'Accept-Profile': databaseSchema,
      },
    },
  });
}

function getMediaUrl(photo: PhotoDownloadRow): URL | null {
  const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;
  const isVideo =
    photo.media_type === 'video' ||
    photo.mime_type?.startsWith('video/') ||
    photo.metadata?.media_type === 'video';

  if (isVideo) {
    const videoPath = photo.video_path || (photo.metadata?.video_path as string | undefined);
    if (!videoPath) return null;
    return new URL(`/videos/${videoPath}`, cdnUrl || imageServiceUrl);
  }

  if (photo.webp_path) {
    return new URL(`/processed/${photo.webp_path}`, cdnUrl || imageServiceUrl);
  }

  if (photo.storage_path) {
    return new URL(photo.storage_path, imageServiceUrl);
  }

  return null;
}

function getFileExtensionFromType(contentType: string): string | null {
  const type = contentType.split(';')[0]?.trim().toLowerCase();
  const extensionMap: Record<string, string> = {
    'image/avif': 'avif',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/svg+xml': 'svg',
    'image/tiff': 'tiff',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
  };

  return type ? extensionMap[type] || null : null;
}

function getFileExtensionFromUrl(url: URL): string | null {
  const extension = url.pathname.split('.').pop();
  return extension && extension !== url.pathname ? extension.toLowerCase() : null;
}

function getDownloadFilename(name: string, sourceUrl: URL, contentType: string | null): string {
  const sanitizedName = name.replace(/[\\/:*?"<>|\r\n]+/g, '-').trim() || 'download';
  const extension = (contentType && getFileExtensionFromType(contentType)) || getFileExtensionFromUrl(sourceUrl);

  if (!extension) {
    return sanitizedName;
  }

  return sanitizedName.replace(/\.[^/.]+$/, '') + `.${extension}`;
}

function encodeContentDispositionFilename(filename: string): string {
  const fallback =
    filename
      .replace(/[^\x20-\x7E]+/g, '_')
      .replace(/["\\]/g, '_')
      .trim() || 'download';
  const encoded = encodeURIComponent(filename).replace(/['()]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(request: NextRequest) {
  const photoId = request.nextUrl.searchParams.get('photoId');

  if (!photoId) {
    return NextResponse.json({ error: 'Missing photo id' }, { status: 400 });
  }

  const auth = await createAuthServer();
  const db = createServiceRoleClient() ?? auth;
  const { data: photo, error: photoError } = await db
    .from('photos')
    .select('id, gallery_id, original_filename, storage_path, webp_path, video_path, mime_type, media_type, metadata')
    .eq('id', photoId)
    .eq('is_deleted', false)
    .single<PhotoDownloadRow>();

  if (photoError || !photo) {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  const { data: gallery, error: galleryError } = await db
    .from('galleries')
    .select('allow_downloads')
    .eq('id', photo.gallery_id)
    .eq('is_deleted', false)
    .single<{ allow_downloads: boolean }>();

  if (galleryError || !gallery) {
    return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
  }

  // Downloads are controlled at the gallery level. The photo id only selects
  // which asset to serve after this owning-gallery permission check passes.
  if (!gallery.allow_downloads) {
    return NextResponse.json({ error: 'Downloads are disabled for this gallery' }, { status: 403 });
  }

  const sourceUrl = getMediaUrl(photo);
  if (!sourceUrl) {
    return NextResponse.json({ error: 'Download source unavailable' }, { status: 404 });
  }

  let assetResponse: Response;
  try {
    assetResponse = await fetch(sourceUrl, {
      redirect: 'manual',
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch media' }, { status: 502 });
  }

  if (!assetResponse.ok || !assetResponse.body) {
    const status =
      assetResponse.status >= 400 && assetResponse.status <= 599 ? assetResponse.status : 502;
    return NextResponse.json({ error: 'Media asset not found' }, { status });
  }

  const contentType = assetResponse.headers.get('content-type') || 'application/octet-stream';
  const filename = getDownloadFilename(photo.original_filename, sourceUrl, contentType);
  const headers = new Headers({
    'Content-Disposition': encodeContentDispositionFilename(filename),
    'Content-Type': contentType,
    'Cache-Control': 'private, no-store',
  });

  const contentLength = assetResponse.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }

  return new NextResponse(assetResponse.body, { headers });
}
