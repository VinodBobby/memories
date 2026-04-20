import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';

export async function PATCH(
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

    const { data: gallery, error: galleryError } = await auth
      .from('galleries')
      .select('user_id')
      .eq('id', id)
      .eq('is_deleted', false)
      .single();

    if (galleryError || !gallery) {
      return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
    }

    const userIsAdmin = await isAdmin(user.id);
    if (gallery.user_id !== user.id && !userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const updates: Record<string, unknown> = {};

    if (typeof body.allow_public_upload === 'boolean') {
      updates.allow_public_upload = body.allow_public_upload;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const { error: updateError } = await auth
      .from('galleries')
      .update(updates)
      .eq('id', id);

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, ...updates });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to update gallery' },
      { status: 500 }
    );
  }
}

export async function DELETE(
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

    // Fetch gallery and user role in parallel (2 queries, but parallel execution)
    const [galleryResult, userRoleResult] = await Promise.all([
      auth
        .from('galleries')
        .select('user_id')
        .eq('id', id)
        .eq('is_deleted', false)
        .single(),
      auth
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single(),
    ]);

    const { data: gallery, error: galleryError } = galleryResult;
    const { data: userRoleData } = userRoleResult;

    if (galleryError || !gallery) {
      return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
    }

    // Check if user is creator (no DB call needed - we already have the data)
    const userIsCreator = gallery.user_id === user.id;
    // Get user role from the query result (default to 'user' if not found)
    const userRole = (userRoleData?.role as 'user' | 'admin') || 'user';
    const userIsAdmin = userRole === 'admin';

    if (!userIsCreator && !userIsAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: Only the creator or admin can delete this gallery' },
        { status: 403 }
      );
    }

    // Soft delete the gallery
    const { error: deleteError } = await auth
      .from('galleries')
      .update({
        is_deleted: true,
        deleted_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    // Also soft delete all photos in the gallery
    const { error: photosDeleteError } = await auth
      .from('photos')
      .update({
        is_deleted: true,
        deleted_at: new Date().toISOString(),
      })
      .eq('gallery_id', id)
      .eq('is_deleted', false);

    if (photosDeleteError) {
      // Log error but don't fail the request
      console.error('Error deleting photos:', photosDeleteError);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete gallery' },
      { status: 500 }
    );
  }
}

