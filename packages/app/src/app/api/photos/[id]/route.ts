import { NextRequest, NextResponse, after } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createAuthServer } from '@/lib/auth/server';
import { collectMediaAssets, purgeAndDeleteAssets } from '@/lib/image-service';

const databaseSchema = process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';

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

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const serviceRole = createServiceRoleClient();
    let auth: Awaited<ReturnType<typeof createAuthServer>> | null = null;
    const getAuth = async () => {
      auth ??= await createAuthServer();
      return auth;
    };

    const db = serviceRole ?? (await getAuth());

    // Fetch the target row first. If it is already gone, skip auth work entirely
    // when service-role access is configured.
    const photoResult = await db
      .from('photos')
      .select('user_id, gallery_id, webp_path, thumbnail_path, video_path, mime_type, media_type, metadata')
      .eq('id', id)
      .eq('is_deleted', false)
      .single();

    const { data: photo, error: photoError } = photoResult;

    if (photoError || !photo) {
      return NextResponse.json({ error: 'Media not found' }, { status: 404 });
    }

    const authClient = await getAuth();
    const {
      data: { user },
    } = await authClient.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: gallery } = photo.gallery_id
      ? await db
          .from('galleries')
          .select('user_id, cover_photo_id')
          .eq('id', photo.gallery_id)
          .single()
      : { data: null };

    const userIsCreator = photo.user_id === user.id;
    const userIsGalleryOwner = (gallery as any)?.user_id === user.id;
    let userIsAdmin = false;

    if (!userIsCreator && !userIsGalleryOwner) {
      const { data: userRoleData } = await db
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single();
      userIsAdmin = userRoleData?.role === 'admin';
    }

    if (!userIsCreator && !userIsGalleryOwner && !userIsAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: Only the creator, gallery owner, or admin can delete this media' },
        { status: 403 }
      );
    }

    // Check if photo is cover photo - if so, clear cover_photo_id from gallery
    if (photo.gallery_id && gallery && (gallery as any).cover_photo_id === id) {
      // Clear cover photo
      await db
        .from('galleries')
        .update({ cover_photo_id: null })
        .eq('id', photo.gallery_id);
    }

    // Soft delete the photo
    const { error: deleteError } = await db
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
