import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';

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
      response.headers.set('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
      return response;
    }

    // Fetch all photos for all galleries in a single query
    // Already optimized: only selects needed columns (no metadata JSONB)
    const { data: allPhotos, error: photosError } = await auth
      .from('photos')
      .select('id, gallery_id, webp_path, thumbnail_path, storage_path, created_at')
      .in('gallery_id', galleryIds)
      .eq('is_deleted', false)
      .order('created_at', { ascending: true });

    if (photosError) {
      console.error('[Galleries API] Error fetching photos:', photosError);
    }

    // Group photos by gallery_id and calculate counts/cover photos
    const photosByGallery = new Map<string, any[]>();
    const countMap = new Map<string, number>();
    const coverMap = new Map<string, any>();

    (allPhotos || []).forEach((photo: any) => {
      const galleryId = photo.gallery_id;
      
      // Initialize array if not exists
      if (!photosByGallery.has(galleryId)) {
        photosByGallery.set(galleryId, []);
      }
      
      photosByGallery.get(galleryId)!.push(photo);
    });

    // Calculate counts and get cover photos (first photo by created_at)
    photosByGallery.forEach((photos, galleryId) => {
      countMap.set(galleryId, photos.length);
      // Cover photo is the first one (already sorted by created_at ascending)
      if (photos.length > 0) {
        coverMap.set(galleryId, {
          id: photos[0].id,
          webp_path: photos[0].webp_path,
          thumbnail_path: photos[0].thumbnail_path,
          storage_path: photos[0].storage_path,
        });
      }
    });

    // Combine galleries with photo counts and cover photos
    const galleriesWithDetails = (galleries || []).map((gallery: any) => ({
      ...gallery,
      photoCount: countMap.get(gallery.id) || 0,
      coverPhoto: coverMap.get(gallery.id) || null,
    }));

    // Add caching headers for better performance
    const response = NextResponse.json({ galleries: galleriesWithDetails || [] });
    response.headers.set('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
    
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


