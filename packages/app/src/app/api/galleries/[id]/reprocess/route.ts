import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';
import { getImageServiceRequestHeaders, getImageServiceServerUrl } from '@/lib/image-service';

async function canManageGallery(galleryId: string) {
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (!user) {
    return { allowed: false as const, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const { data: gallery, error } = await auth
    .from('galleries')
    .select('user_id')
    .eq('id', galleryId)
    .eq('is_deleted', false)
    .single();

  if (error || !gallery) {
    return { allowed: false as const, response: NextResponse.json({ error: 'Gallery not found' }, { status: 404 }) };
  }

  const userIsAdmin = await isAdmin(user.id);
  if (gallery.user_id !== user.id && !userIsAdmin) {
    return { allowed: false as const, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  const {
    data: { session },
  } = await auth.auth.getSession();

  if (!session?.access_token || session.user.id !== user.id) {
    return {
      allowed: false as const,
      response: NextResponse.json({ error: 'Authenticated session token not available' }, { status: 401 }),
    };
  }

  return { allowed: true as const, accessToken: session.access_token };
}

async function readJsonResponse(response: Response) {
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (!text) {
    return {};
  }

  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      return { error: 'Image service returned invalid JSON' };
    }
  }

  if (response.headers.has('cf-ray') || text.includes('<title>Just a moment...</title>')) {
    return {
      error:
        'Image service request was blocked by Cloudflare. Add a Cloudflare bypass for this maintenance request or set IMAGE_SERVICE_INTERNAL_URL to an origin/internal image-service URL.',
    };
  }

  return { error: `Image service returned a non-JSON response (${response.status})` };
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const access = await canManageGallery(id);
  if (!access.allowed) {
    return access.response;
  }

  const config = getImageServiceServerUrl({ allowPublicUrl: true });
  if (!config.ok) {
    return NextResponse.json({ error: config.error }, { status: 503 });
  }

  const body = await request.json().catch(() => ({}));
  let serviceResponse: Response;
  try {
    serviceResponse = await fetch(`${config.imageServiceUrl}/api/galleries/${id}/reprocess`, {
      method: 'POST',
      headers: getImageServiceRequestHeaders({
        'Content-Type': 'application/json',
        Authorization: `Bearer ${access.accessToken}`,
      }),
      body: JSON.stringify(body),
    });
  } catch (error) {
    console.error('[Reprocess] Image service start request failed:', error);
    return NextResponse.json({ error: 'Image service is unavailable' }, { status: 502 });
  }

  const data = await readJsonResponse(serviceResponse);
  if (typeof data.jobId === 'string') {
    data.statusUrl = `/api/galleries/${id}/reprocess?jobId=${encodeURIComponent(data.jobId)}`;
  }

  return NextResponse.json(data, { status: serviceResponse.status });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const access = await canManageGallery(id);
  if (!access.allowed) {
    return access.response;
  }

  const jobId = request.nextUrl.searchParams.get('jobId');
  if (!jobId) {
    return NextResponse.json({ error: 'Missing jobId' }, { status: 400 });
  }

  const config = getImageServiceServerUrl({ allowPublicUrl: true });
  if (!config.ok) {
    return NextResponse.json({ error: config.error }, { status: 503 });
  }

  let serviceResponse: Response;
  try {
    serviceResponse = await fetch(`${config.imageServiceUrl}/api/reprocess/jobs/${encodeURIComponent(jobId)}`, {
      headers: getImageServiceRequestHeaders({
        Authorization: `Bearer ${access.accessToken}`,
      }),
    });
  } catch (error) {
    console.error('[Reprocess] Image service status request failed:', error);
    return NextResponse.json({ error: 'Image service is unavailable' }, { status: 502 });
  }

  const data = await readJsonResponse(serviceResponse);
  const job = data.job as { galleryId?: unknown } | undefined;
  if (serviceResponse.ok && job?.galleryId !== id) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  return NextResponse.json(data, { status: serviceResponse.status });
}
