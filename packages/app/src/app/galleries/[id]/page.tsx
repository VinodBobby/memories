import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';
import GalleryView from '@/components/galleries/GalleryView';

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

async function getGalleryMetadata(id: string, userId: string, userIsAdmin: boolean) {
  const auth = await createAuthServer();
  
  let query = auth
    .from('galleries')
    .select('*')
    .eq('id', id)
    .eq('is_deleted', false);
  
  if (!userIsAdmin) {
    query = query.eq('user_id', userId);
  }
  
  const { data: gallery } = await query.single();

  if (!gallery) return null;

  const coverPhotoId = (gallery as any).cover_photo_id || null;
  
  // Get cover photo if exists
  let coverImageUrl: string | undefined;
  let coverImageWidth: number | undefined;
  let coverImageHeight: number | undefined;
  
  if (coverPhotoId) {
    const { data: coverPhoto } = await auth
      .from('photos')
      .select('*')
      .eq('id', coverPhotoId)
      .eq('is_deleted', false)
      .single();

    if (coverPhoto) {
      coverImageUrl = getPhotoUrl(coverPhoto);
      coverImageWidth = coverPhoto.width;
      coverImageHeight = coverPhoto.height;
    }
  }

  // If no cover photo, use first photo as fallback
  if (!coverImageUrl) {
    const { data: firstPhoto } = await auth
      .from('photos')
      .select('*')
      .eq('gallery_id', id)
      .eq('is_deleted', false)
      .order('created_at', { ascending: true })
      .limit(1)
      .single();

    if (firstPhoto) {
      coverImageUrl = getPhotoUrl(firstPhoto);
      coverImageWidth = firstPhoto.width;
      coverImageHeight = firstPhoto.height;
    }
  }

  // Get photo count
  const { count } = await auth
    .from('photos')
    .select('*', { count: 'exact', head: true })
    .eq('gallery_id', id)
    .eq('is_deleted', false);

  return {
    gallery,
    coverImageUrl,
    coverImageWidth,
    coverImageHeight,
    photoCount: count || 0,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (!user) {
    return {
      title: 'Gallery - Memories',
    };
  }

  const userIsAdmin = await isAdmin(user.id);
  const galleryData = await getGalleryMetadata(id, user.id, userIsAdmin);
  
  if (!galleryData) {
    return {
      title: 'Gallery - Memories',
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

