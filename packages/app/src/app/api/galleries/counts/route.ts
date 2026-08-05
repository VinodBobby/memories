import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_GALLERY_IDS = 100;

export async function GET(request: NextRequest) {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const galleryIds = [...new Set(
      (request.nextUrl.searchParams.get('ids') || '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => UUID_PATTERN.test(id)),
    )].slice(0, MAX_GALLERY_IDS);

    if (galleryIds.length === 0) {
      return NextResponse.json({ counts: {} });
    }

    const { data, error } = await auth.rpc('get_gallery_photo_counts', {
      p_gallery_ids: galleryIds,
    });

    if (error) {
      console.error('[Gallery Counts API] Query error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const counts = Object.fromEntries(
      (data || []).map((row: { gallery_id: string; photo_count: number | string }) => [
        row.gallery_id,
        Number(row.photo_count || 0),
      ]),
    );

    return NextResponse.json({ counts });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch gallery counts' },
      { status: 500 },
    );
  }
}

