import { NextResponse } from 'next/server';

const SOCIAL_IMAGE_CACHE_CONTROL = 'public, max-age=315360000, immutable';

function getImageServiceUrl(): string {
  return (process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081').replace(/\/+$/, '');
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token: tokenWithExtension } = await params;
  const token = tokenWithExtension.endsWith('.jpg')
    ? tokenWithExtension.slice(0, -'.jpg'.length)
    : tokenWithExtension;

  if (!/^[A-Za-z0-9_-]+$/.test(token)) {
    return NextResponse.json({ error: 'Invalid image token' }, { status: 400 });
  }

  const imageResponse = await fetch(`${getImageServiceUrl()}/processed/social/${token}.jpg`, {
    headers: {
      Accept: 'image/jpeg',
    },
  });

  if (!imageResponse.ok || !imageResponse.body) {
    return NextResponse.json({ error: 'Social image not found' }, { status: 404 });
  }

  const headers = new Headers();
  headers.set('Content-Type', 'image/jpeg');
  headers.set('Cache-Control', SOCIAL_IMAGE_CACHE_CONTROL);
  headers.set('CDN-Cache-Control', SOCIAL_IMAGE_CACHE_CONTROL);
  headers.set('Cloudflare-CDN-Cache-Control', SOCIAL_IMAGE_CACHE_CONTROL);

  const contentLength = imageResponse.headers.get('Content-Length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }

  return new NextResponse(imageResponse.body, {
    status: 200,
    headers,
  });
}
