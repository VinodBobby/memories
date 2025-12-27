import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';
import GalleryView from '@/components/galleries/GalleryView';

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
  if (coverPhotoId) {
    const { data: coverPhoto } = await auth
      .from('photos')
      .select('*')
      .eq('id', coverPhotoId)
      .eq('is_deleted', false)
      .single();

    if (coverPhoto) {
      const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
      const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;
      
      if (cdnUrl && coverPhoto.webp_path) {
        coverImageUrl = `${cdnUrl}/processed/${coverPhoto.webp_path}`;
      } else if (coverPhoto.webp_path) {
        coverImageUrl = `${imageServiceUrl}/processed/${coverPhoto.webp_path}`;
      } else if (coverPhoto.storage_path) {
        coverImageUrl = `${imageServiceUrl}/${coverPhoto.storage_path}`;
      }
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

  const { gallery, coverImageUrl, photoCount } = galleryData;
  const title = `${gallery.name} - Memories`;
  const description = photoCount > 0 
    ? `${gallery.name} - A media gallery with ${photoCount} ${photoCount === 1 ? 'media' : 'media'}. View and share your memories.`
    : `${gallery.name} - A media gallery on Memories. View and share your memories.`;

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:8080';
  const galleryUrl = `${baseUrl}/galleries/${id}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url: galleryUrl,
      images: coverImageUrl ? [
        {
          url: coverImageUrl,
          width: 1200,
          height: 630,
          alt: gallery.name,
        },
      ] : [],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: coverImageUrl ? [coverImageUrl] : [],
    },
  };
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

