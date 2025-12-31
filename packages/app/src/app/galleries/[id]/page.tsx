import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';
import GalleryView from '@/components/galleries/GalleryView';

const databaseSchema = process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';

function createServiceRoleClient() {
  const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
  const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl || !serviceRoleKey) {
    // Log warning but don't throw - allows graceful fallback
    console.warn('[Metadata] Missing DATABASE_SERVICE_ROLE_KEY - metadata may not work for anonymous users');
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
    console.error('[Metadata] Failed to create service role client:', error);
    return null;
  }
}

function getPhotoUrl(photo: any): string {
  const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;
  
  if (cdnUrl && photo.webp_path) {
    return `${cdnUrl}/processed/${photo.webp_path}`;
  } else if (photo.webp_path) {
    return `${imageServiceUrl}/processed/${photo.webp_path}`;
  } else if (photo.storage_path) {
    return `${imageServiceUrl}/${photo.storage_path}`;
  }
  return '';
}

async function getGalleryMetadata(id: string, useServiceRole: boolean = false) {
  let client;
  
  if (useServiceRole) {
    client = createServiceRoleClient();
    if (!client) {
      // Service role client creation failed - return null to use fallback metadata
      console.error('[Metadata] Service role client creation failed - check DATABASE_SERVICE_ROLE_KEY');
      return null;
    }
    console.log('[Metadata] Using service role client for anonymous metadata access');
  } else {
    client = await createAuthServer();
  }
  
  try {
    const { data: gallery, error: galleryError } = await client
      .from('galleries')
      .select('*')
      .eq('id', id)
      .eq('is_deleted', false)
      .single();

    if (galleryError || !gallery) {
      if (useServiceRole) {
        console.error('[Metadata] Failed to fetch gallery with service role:', {
          error: galleryError?.message,
          code: galleryError?.code,
          details: galleryError?.details,
          hint: galleryError?.hint,
        });
      }
      return null;
    }

    const coverPhotoId = (gallery as any).cover_photo_id || null;
    
    // Get cover photo if exists
    let coverImageUrl: string | undefined;
    let coverImageWidth: number | undefined;
    let coverImageHeight: number | undefined;
    
    if (coverPhotoId) {
      const { data: coverPhoto, error: coverPhotoError } = await client
        .from('photos')
        .select('*')
        .eq('id', coverPhotoId)
        .eq('is_deleted', false)
        .single();

      if (coverPhotoError && useServiceRole) {
        console.error('[Metadata] Failed to fetch cover photo with service role:', {
          error: coverPhotoError?.message,
          code: coverPhotoError?.code,
          details: coverPhotoError?.details,
        });
      }

      if (coverPhoto && !coverPhotoError) {
        coverImageUrl = getPhotoUrl(coverPhoto);
        coverImageWidth = coverPhoto.width;
        coverImageHeight = coverPhoto.height;
      }
    }

    // If no cover photo, use first photo as fallback
    if (!coverImageUrl) {
      const { data: firstPhoto, error: firstPhotoError } = await client
        .from('photos')
        .select('*')
        .eq('gallery_id', id)
        .eq('is_deleted', false)
        .order('created_at', { ascending: true })
        .limit(1)
        .single();

      if (firstPhotoError && useServiceRole) {
        console.error('[Metadata] Failed to fetch first photo with service role:', {
          error: firstPhotoError?.message,
          code: firstPhotoError?.code,
          details: firstPhotoError?.details,
        });
      }

      if (firstPhoto && !firstPhotoError) {
        coverImageUrl = getPhotoUrl(firstPhoto);
        coverImageWidth = firstPhoto.width;
        coverImageHeight = firstPhoto.height;
      }
    }

    // Get photo count
    const { count, error: countError } = await client
      .from('photos')
      .select('*', { count: 'exact', head: true })
      .eq('gallery_id', id)
      .eq('is_deleted', false);

    if (countError && useServiceRole) {
      console.error('[Metadata] Failed to get photo count with service role:', {
        error: countError?.message,
        code: countError?.code,
        details: countError?.details,
      });
    }

    return {
      gallery,
      coverImageUrl,
      coverImageWidth,
      coverImageHeight,
      photoCount: count || 0,
    };
  } catch (error) {
    if (useServiceRole) {
      console.error('[Metadata] Error fetching gallery metadata with service role:', error);
    }
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  
  // Try to get authenticated user, but don't fail if not available
  // Social media crawlers don't have authentication
  let user = null;
  let userIsAdmin = false;
  
  try {
    const auth = await createAuthServer();
    const { data: { user: authUser } } = await auth.auth.getUser();
    if (authUser) {
      user = authUser;
      userIsAdmin = await isAdmin(authUser.id);
    }
  } catch {
    // No authenticated user - use service role for metadata (public access)
  }

  // Use service role client for metadata generation if no user
  // This allows social media crawlers to access gallery metadata
  const galleryData = await getGalleryMetadata(id, !user);
  
  if (!galleryData) {
    return {
      title: 'Gallery - Memories',
      description: 'View and share your memories',
    };
  }

  const { gallery, coverImageUrl, coverImageWidth, coverImageHeight, photoCount } = galleryData;
  const title = `${gallery.name} - Memories`;
  
  // Use gallery description if available, otherwise generate one
  let description: string;
  if (gallery.description) {
    description = gallery.description;
  } else if (photoCount > 0) {
    description = `${gallery.name} - A media gallery with ${photoCount} ${photoCount === 1 ? 'item' : 'items'}. View and share your memories.`;
  } else {
    description = `${gallery.name} - A media gallery on Memories. View and share your memories.`;
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:8080';
  const galleryUrl = `${baseUrl}/galleries/${id}`;
  const siteName = 'Memories';

  // Ensure image URL is absolute, HTTPS, and publicly accessible
  // Social media crawlers require absolute HTTPS URLs (no localhost, no HTTP)
  let absoluteImageUrl: string | undefined;
  if (coverImageUrl) {
    try {
      const url = new URL(coverImageUrl);
      // Skip localhost URLs - social media crawlers can't access them
      if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
        absoluteImageUrl = undefined;
      } else {
        // Convert HTTP to HTTPS for production (social media requires HTTPS)
        if (url.protocol === 'http:' && !url.hostname.includes('localhost')) {
          url.protocol = 'https:';
        }
        absoluteImageUrl = url.href;
      }
    } catch {
      // If coverImageUrl is relative, make it absolute
      // Prefer CDN URL for public access, fallback to image service URL
      const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;
      const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
      const baseImageUrl = cdnUrl || imageServiceUrl;
      
      // Only use if not localhost
      if (baseImageUrl && !baseImageUrl.includes('localhost')) {
        const fullUrl = `${baseImageUrl}${coverImageUrl.startsWith('/') ? '' : '/'}${coverImageUrl}`;
        try {
          const url = new URL(fullUrl);
          // Convert HTTP to HTTPS
          if (url.protocol === 'http:') {
            url.protocol = 'https:';
          }
          absoluteImageUrl = url.href;
        } catch {
          absoluteImageUrl = undefined;
        }
      }
    }
  }

  // Prepare image metadata
  const imageMetadata = absoluteImageUrl ? {
    url: absoluteImageUrl,
    width: coverImageWidth || 1200,
    height: coverImageHeight || 630,
    alt: gallery.name,
  } : undefined;

  const metadata: Metadata = {
    title,
    description,
    alternates: {
      canonical: galleryUrl,
    },
    openGraph: {
      title,
      description,
      type: 'website',
      url: galleryUrl,
      siteName,
      locale: 'en_US',
      images: imageMetadata ? [imageMetadata] : [],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: absoluteImageUrl ? [absoluteImageUrl] : [],
    },
  };

  if (imageMetadata) {
    metadata.other = {
      'og:image:secure_url': imageMetadata.url,
      'og:image:type': 'image/webp',
    };
  }

  return metadata;
}

export default async function GalleryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (!user) {
    redirect('/auth/login');
  }

  const userIsAdmin = await isAdmin(user.id);
  
  let query = auth
    .from('galleries')
    .select('*')
    .eq('id', id)
    .eq('is_deleted', false);
  
  if (!userIsAdmin) {
    query = query.eq('user_id', user.id);
  }
  
  const { data: gallery, error: galleryError } = await query.single();

  if (galleryError || !gallery) {
    redirect('/galleries');
  }

  // Order photos by created_at ascending (oldest first)
  // Select only needed columns (exclude metadata JSONB to reduce payload size)
  const { data: photos, error: photosError } = await auth
    .from('photos')
    .select('id, gallery_id, user_id, original_filename, storage_path, webp_path, thumbnail_path, width, height, file_size, mime_type, is_deleted, created_at, updated_at, deleted_at')
    .eq('gallery_id', id)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true });

  if (photosError) {
    console.error('Error fetching photos:', photosError);
  }

  // Get cover photo ID from gallery (if cover_photo_id column exists)
  const coverPhotoId = (gallery as any).cover_photo_id || null;

  return (
    <GalleryView
      gallery={gallery}
      photos={photos || []}
      userId={user.id}
      initialCoverPhotoId={coverPhotoId}
    />
  );
}

