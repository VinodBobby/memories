import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';

export async function GET(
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

    // Fetch photos - ordered by created_at ascending (oldest first)
    // Select only needed columns (exclude metadata JSONB to reduce payload size)
    const { data: photos, error } = await auth
      .from('photos')
      .select('id, gallery_id, user_id, original_filename, storage_path, webp_path, thumbnail_path, width, height, file_size, mime_type, is_deleted, created_at, updated_at, deleted_at')
      .eq('gallery_id', id)
      .eq('is_deleted', false)
      .order('created_at', { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ photos: photos || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch media' },
      { status: 500 }
    );
  }
}


