import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';
import GalleryView from '@/components/galleries/GalleryView';
import { getPublicAppUrl, toHttpsIfPublic } from '@/lib/url';

const databaseSchema = process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';
const SOCIAL_IMAGE_WIDTH = 1200;
const SOCIAL_IMAGE_HEIGHT = 630;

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

function isVideoPhoto(photo: any): boolean {
  return (
    photo.mime_type?.startsWith('video/') ||
    (photo.metadata as Record<string, unknown> | null)?.media_type === 'video'
  );
}

function getSocialImageUrl(photo: any): string {
  if (isVideoPhoto(photo)) {
    return '';
  }

  const sourcePath = photo.webp_path || photo.thumbnail_path || photo.storage_path;
  if (!sourcePath) return '';

  const sourceToken = Buffer.from(sourcePath, 'utf8').toString('base64url');
  return `${getPublicAppUrl()}/api/social-image/${sourceToken}.jpg`;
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

    // Always return gallery data, even if photo queries fail
    // This ensures metadata is populated with at least gallery name and description
    const coverPhotoId = (gallery as any).cover_photo_id || null;
    
    // Get cover photo if exists
    let coverImageUrl: string | undefined;
    let coverImageWidth: number | undefined;
    let coverImageHeight: number | undefined;
    
    if (coverPhotoId) {
      try {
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
          coverImageUrl = getSocialImageUrl(coverPhoto);
          coverImageWidth = SOCIAL_IMAGE_WIDTH;
          coverImageHeight = SOCIAL_IMAGE_HEIGHT;
        }
      } catch (error) {
        if (useServiceRole) {
          console.error('[Metadata] Exception fetching cover photo:', error);
        }
      }
    }

    // If no cover photo, use first photo as fallback
    if (!coverImageUrl) {
      try {
        const { data: firstPhotos, error: firstPhotoError } = await client
          .from('photos')
          .select('*')
          .eq('gallery_id', id)
          .eq('is_deleted', false)
          .order('created_at', { ascending: true })
          .limit(10);

        if (firstPhotoError && useServiceRole) {
          console.error('[Metadata] Failed to fetch first photo with service role:', {
            error: firstPhotoError?.message,
            code: firstPhotoError?.code,
            details: firstPhotoError?.details,
          });
        }

        const firstPhoto = firstPhotos?.find((photo: any) => !isVideoPhoto(photo));

        if (firstPhoto && !firstPhotoError) {
          coverImageUrl = getSocialImageUrl(firstPhoto);
          coverImageWidth = SOCIAL_IMAGE_WIDTH;
          coverImageHeight = SOCIAL_IMAGE_HEIGHT;
        }
      } catch (error) {
        if (useServiceRole) {
          console.error('[Metadata] Exception fetching first photo:', error);
        }
      }
    }

    // Get photo count (non-blocking - use 0 if it fails)
    let photoCount = 0;
    try {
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
      } else {
        photoCount = count || 0;
      }
    } catch (error) {
      if (useServiceRole) {
        console.error('[Metadata] Exception getting photo count:', error);
      }
    }

    // Always return gallery data, even if photo queries failed
    // This ensures metadata is populated with gallery name and description
    return {
      gallery,
      coverImageUrl,
      coverImageWidth,
      coverImageHeight,
      photoCount,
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

  // Prefer anon/auth client first (works if public SELECT policies exist),
  // then fallback to service role for environments with restrictive RLS.
  const galleryData =
    (await getGalleryMetadata(id, false)) ?? (await getGalleryMetadata(id, true));
  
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

  const baseUrl = getPublicAppUrl();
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
        absoluteImageUrl = toHttpsIfPublic(url.href);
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
          absoluteImageUrl = toHttpsIfPublic(new URL(fullUrl).href);
        } catch {
          absoluteImageUrl = undefined;
        }
      }
    }
  }

  // Prepare image metadata
  const imageMetadata = absoluteImageUrl ? {
    url: absoluteImageUrl,
    secureUrl: absoluteImageUrl,
    width: coverImageWidth || 1200,
    height: coverImageHeight || 630,
    alt: gallery.name,
    type: 'image/jpeg',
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
      images: imageMetadata ? [imageMetadata] : [],
    },
  };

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
  
  // Public gallery view: do not redirect anonymous users.
  // Fetch data with anon/auth client first (works if public SELECT policies exist),
  // then fallback to service role for environments with restrictive RLS.
  const serviceRoleClient = createServiceRoleClient();
  const dataClient = serviceRoleClient ?? auth;

  const { data: gallery, error: galleryError } = await dataClient
    .from('galleries')
    .select('*')
    .eq('id', id)
    .eq('is_deleted', false)
    .single();

  if (galleryError || !gallery) {
    redirect('/');
  }

  // Order photos by created_at ascending (oldest first)
  // Include metadata column — video records store media_type, video_path, and duration there
  const { data: photos, error: photosError } = await dataClient
    .from('photos')
    .select('id, gallery_id, user_id, original_filename, storage_path, webp_path, thumbnail_path, width, height, file_size, mime_type, metadata, is_deleted, created_at, updated_at, deleted_at')
    .eq('gallery_id', id)
    .eq('is_deleted', false)
    .order('created_at', { ascending: true });

  if (photosError) {
    console.error('Error fetching photos:', photosError);
  }

  const coverPhotoId = (gallery as any).cover_photo_id || null;

  return (
    <GalleryView
      gallery={gallery}
      photos={photos || []}
      userId={user?.id}
      initialCoverPhotoId={coverPhotoId}
    />
  );
}
