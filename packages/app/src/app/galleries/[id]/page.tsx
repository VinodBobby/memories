import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import GalleryView from '@/components/galleries/GalleryView';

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

  const { data: gallery, error: galleryError } = await auth
    .from('galleries')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .eq('is_deleted', false)
    .single();

  if (galleryError || !gallery) {
    redirect('/galleries');
  }

  const { data: photos, error: photosError } = await auth
    .from('photos')
    .select('*')
    .eq('gallery_id', id)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false });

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

