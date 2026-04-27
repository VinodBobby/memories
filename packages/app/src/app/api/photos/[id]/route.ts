import { NextRequest, NextResponse, after } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { collectMediaAssets, purgeAndDeleteAssets } from '@/lib/image-service';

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

    // Fetch photo and user role in parallel (2 queries, but parallel execution)
    const [photoResult, userRoleResult] = await Promise.all([
      auth
        .from('photos')
        .select('user_id, gallery_id, webp_path, thumbnail_path, video_path, mime_type, media_type')
        .eq('id', id)
        .eq('is_deleted', false)
        .single(),
      auth
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single(),
    ]);

    const { data: photo, error: photoError } = photoResult;
    const { data: userRoleData } = userRoleResult;

    if (photoError || !photo) {
      return NextResponse.json({ error: 'Media not found' }, { status: 404 });
    }

    // Check if user is creator (no DB call needed - we already have the data)
    const userIsCreator = photo.user_id === user.id;
    // Get user role from the query result (default to 'user' if not found)
    const userRole = (userRoleData?.role as 'user' | 'admin') || 'user';
    const userIsAdmin = userRole === 'admin';

    if (!userIsCreator && !userIsAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: Only the creator or admin can delete this media' },
        { status: 403 }
      );
    }

    // Check if photo is cover photo - if so, clear cover_photo_id from gallery
    if (photo.gallery_id) {
      const { data: gallery } = await auth
        .from('galleries')
        .select('cover_photo_id')
        .eq('id', photo.gallery_id)
        .single();

      if (gallery && (gallery as any).cover_photo_id === id) {
        // Clear cover photo
        await auth
          .from('galleries')
          .update({ cover_photo_id: null })
          .eq('id', photo.gallery_id);
      }
    }

    // Soft delete the photo
    const { error: deleteError } = await auth
      .from('photos')
      .update({
        is_deleted: true,
        deleted_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    // Purge CDN cache and remove processed/video derivatives from disk AFTER responding.
    // Originals in uploads/ are retained. The response does not wait on purge/unlink,
    // so a slow image service or CDN can't cause the client to retry and see "Media not found".
    const assets = collectMediaAssets(
      [photo as Parameters<typeof collectMediaAssets>[0][number]],
      {
        imageServiceUrl:
          process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
        cdnUrl: process.env.NEXT_PUBLIC_CDN_URL,
      },
    );
    after(async () => {
      try {
        await purgeAndDeleteAssets(assets);
      } catch (err) {
        console.error('[photo delete] background purge/unlink failed:', err);
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to delete media' },
      { status: 500 }
    );
  }
}

