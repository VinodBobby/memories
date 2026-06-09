import { NextRequest, NextResponse } from 'next/server';

const ASSET_PATH_PREFIXES = ['/processed/', '/videos/'];

function getConfiguredAssetBases(): URL[] {
  const urls = [
    process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
    process.env.NEXT_PUBLIC_CDN_URL,
  ];

  return urls.flatMap((url) => {
    if (!url) return [];
    try {
      return [new URL(url)];
    } catch {
      return [];
    }
  });
}

function getBasePath(baseUrl: URL): string {
  return baseUrl.pathname === '/' ? '' : baseUrl.pathname.replace(/\/+$/, '');
}

function getAssetPath(sourceUrl: URL, baseUrl: URL): string | null {
  if (sourceUrl.origin !== baseUrl.origin) {
    return null;
  }

  const basePath = getBasePath(baseUrl);
  if (!basePath) {
    return sourceUrl.pathname;
  }

  if (sourceUrl.pathname === basePath) {
    return '/';
  }

  return sourceUrl.pathname.startsWith(`${basePath}/`)
    ? sourceUrl.pathname.slice(basePath.length)
    : null;
}

function isAllowedAssetUrl(sourceUrl: URL): boolean {
  return getConfiguredAssetBases().some((baseUrl) => {
    const assetPath = getAssetPath(sourceUrl, baseUrl);
    return !!assetPath && ASSET_PATH_PREFIXES.some((prefix) => assetPath.startsWith(prefix));
  });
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
  const fallback = filename
    .replace(/[^\x20-\x7E]+/g, '_')
    .replace(/["\\]/g, '_')
    .trim() || 'download';
  const encoded = encodeURIComponent(filename).replace(/['()]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get('src');
  const requestedFilename = request.nextUrl.searchParams.get('filename') || 'download';

  if (!source) {
    return NextResponse.json({ error: 'Missing download source' }, { status: 400 });
  }

  let sourceUrl: URL;
  try {
    sourceUrl = new URL(source);
  } catch {
    return NextResponse.json({ error: 'Invalid download source' }, { status: 400 });
  }

  if (!isAllowedAssetUrl(sourceUrl)) {
    return NextResponse.json({ error: 'Download source is not allowed' }, { status: 403 });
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
    const status = assetResponse.status >= 400 && assetResponse.status <= 599
      ? assetResponse.status
      : 502;
    return NextResponse.json({ error: 'Media not found' }, { status });
  }

  const contentType = assetResponse.headers.get('content-type') || 'application/octet-stream';
  const filename = getDownloadFilename(requestedFilename, sourceUrl, contentType);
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
