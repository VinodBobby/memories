import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';

const databaseSchema = process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';

function createServiceRoleClient() {
  const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
  const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl || !serviceRoleKey) {
    return null;
  }

  try {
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
  } catch (error) {
    console.error('[Galleries API] Failed to create service role client:', error);
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin using helper function
    const userIsAdmin = await isAdmin(user.id);

    // Build query - admins see all galleries, users see only their own
    let query = auth
      .from('galleries')
      .select('*')
      .eq('is_deleted', false);

    // Note: RLS policies should allow admins to see all galleries via "Admins can view any gallery"
    // We don't filter by user_id for admins to allow RLS to handle the access control
    // For non-admins, we still filter at app level for clarity (though RLS also enforces this)
    if (!userIsAdmin) {
      query = query.eq('user_id', user.id);
    }

    const { data: galleries, error } = await query.order('created_at', { ascending: false });

    if (error) {
      console.error('[Galleries API] Query error:', error);
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Optimize: Fetch all photos for all galleries in a single query
    // The composite index (gallery_id, is_deleted, created_at) will optimize this query
    const galleryIds = (galleries || []).map((g: any) => g.id);
    
    if (galleryIds.length === 0) {
      const response = NextResponse.json({ galleries: [] });
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }

    const photoClient = createServiceRoleClient() ?? auth;

    // Fetch all photos for all galleries in batches and page through each batch.
    // A single `.limit(10000)` can still truncate older/later galleries when the
    // workspace has more than 10k media rows overall.
    let allPhotos: any[] = [];
    const galleryBatchSize = 500;
    const photoPageSize = 1000;
    for (let i = 0; i < galleryIds.length; i += galleryBatchSize) {
      const batch = galleryIds.slice(i, i + galleryBatchSize);
      let from = 0;

      for (;;) {
        const { data: batchPhotos, error: batchError } = await photoClient
          .from('photos')
          .select('id, gallery_id, webp_path, thumbnail_path, storage_path, mime_type, created_at')
          .in('gallery_id', batch)
          .eq('is_deleted', false)
          .order('created_at', { ascending: true })
          .range(from, from + photoPageSize - 1);

        if (batchError) {
          console.error('[Galleries API] Error fetching photos batch:', batchError);
          break;
        }

        allPhotos = allPhotos.concat(batchPhotos || []);

        if (!batchPhotos || batchPhotos.length < photoPageSize) {
          break;
        }

        from += photoPageSize;
      }
    }

    // Group photos by gallery_id and calculate counts/cover photos
    const photosByGallery = new Map<string, any[]>();
    const countMap = new Map<string, number>();
    const coverMap = new Map<string, any>();

    allPhotos.forEach((photo: any) => {
      const galleryId = photo.gallery_id;
      if (!photosByGallery.has(galleryId)) {
        photosByGallery.set(galleryId, []);
      }
      photosByGallery.get(galleryId)!.push(photo);
    });

    // Build a lookup of explicit cover_photo_id from gallery data
    const explicitCoverIds = new Map<string, string>();
    (galleries || []).forEach((g: any) => {
      if (g.cover_photo_id) {
        explicitCoverIds.set(g.id, g.cover_photo_id);
      }
    });

    photosByGallery.forEach((photos, galleryId) => {
      countMap.set(galleryId, photos.length);

      const isImage = (p: any) => !p.mime_type || !p.mime_type.startsWith('video/');

      // 1. Use explicit cover_photo_id if set and it's an image
      const explicitId = explicitCoverIds.get(galleryId);
      if (explicitId) {
        const explicit = photos.find((p: any) => p.id === explicitId);
        if (explicit && isImage(explicit)) {
          coverMap.set(galleryId, {
            id: explicit.id,
            webp_path: explicit.webp_path,
            thumbnail_path: explicit.thumbnail_path,
            storage_path: explicit.storage_path,
          });
          return;
        }
      }

      // 2. Fall back to first image (skip videos)
      const firstImage = photos.find(isImage);
      if (firstImage) {
        coverMap.set(galleryId, {
          id: firstImage.id,
          webp_path: firstImage.webp_path,
          thumbnail_path: firstImage.thumbnail_path,
          storage_path: firstImage.storage_path,
        });
      }
      // 3. If only videos, coverMap stays empty → frontend shows gallery name text
    });

    // Combine galleries with photo counts and cover photos
    const galleriesWithDetails = (galleries || []).map((gallery: any) => ({
      ...gallery,
      photoCount: countMap.get(gallery.id) || 0,
      coverPhoto: coverMap.get(gallery.id) || null,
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
