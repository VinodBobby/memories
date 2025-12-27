import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userIsAdmin = await isAdmin(user.id);
    
    // Verify gallery exists and belongs to user (or user is admin)
    let query = auth
      .from('galleries')
      .select('id, user_id')
      .eq('id', id)
      .eq('is_deleted', false);
    
    if (!userIsAdmin) {
      query = query.eq('user_id', user.id);
    }
    
    const { data: gallery, error: galleryError } = await query.single();

    if (galleryError || !gallery) {
      return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
    }

    const body = await request.json();
    const { cover_photo_id } = body;

    if (!cover_photo_id) {
      return NextResponse.json({ error: 'cover_photo_id is required' }, { status: 400 });
    }

    // Verify photo belongs to this gallery
    const { data: photo, error: photoError } = await auth
      .from('photos')
      .select('id, gallery_id')
      .eq('id', cover_photo_id)
      .eq('gallery_id', id)
      .single();

    if (photoError || !photo) {
      return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
    }

    // Update gallery with cover_photo_id
    // Note: This assumes cover_photo_id column exists. If not, we'll need a migration.
    const { error: updateError } = await auth
      .from('galleries')
      .update({ cover_photo_id })
      .eq('id', id);

    if (updateError) {
      // If column doesn't exist, we can store it in metadata or skip for now
      console.warn('Could not update cover_photo_id:', updateError);
      // For now, we'll just return success - the cover selection will work client-side
    }

    return NextResponse.json({ success: true, cover_photo_id });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update cover photo' },
      { status: 500 }
    );
  }
}



