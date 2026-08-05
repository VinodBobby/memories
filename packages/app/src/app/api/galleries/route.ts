import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';

export async function GET() {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: summaries, error } = await auth.rpc('list_gallery_summaries');

    if (error) {
      console.error('[Galleries API] Summary query error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const galleriesWithDetails = (summaries || []).map((gallery: any) => ({
      ...gallery,
      photoCount: Number(gallery.photo_count || 0),
      imageCount: gallery.image_count == null ? undefined : Number(gallery.image_count),
      videoCount: gallery.video_count == null ? undefined : Number(gallery.video_count),
      coverPhoto: gallery.cover_photo || null,
    }));

    // The gallery list should reflect fresh media counts/covers immediately.
    const response = NextResponse.json({ galleries: galleriesWithDetails || [] });
    response.headers.set('Cache-Control', 'no-store');
    
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch galleries' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, description, event_date } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Gallery name is required' }, { status: 400 });
    }

    // Use creation date if event_date is not provided
    const eventDateToUse = event_date || new Date().toISOString();

    const { data: gallery, error } = await auth
      .from('galleries')
      .insert({
        user_id: user.id,
        name: name.trim(),
        description: description?.trim() || null,
        event_date: eventDateToUse,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ gallery });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create gallery' },
      { status: 500 }
    );
  }
}
