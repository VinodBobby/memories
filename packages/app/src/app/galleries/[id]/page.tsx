import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import { createDatabaseClient } from '@/lib/database/client';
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

  const db = createDatabaseClient();
  const { data: gallery, error: galleryError } = await db
    .from('galleries')
    .select('*')
    .eq('id', id)
    .eq('user_id', user.id)
    .eq('is_deleted', false)
    .single();

  if (galleryError || !gallery) {
    redirect('/galleries');
  }

  const { data: photos, error: photosError } = await db
    .from('photos')
    .select('*')
    .eq('gallery_id', id)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false });

  if (photosError) {
    console.error('Error fetching photos:', photosError);
  }

  return (
    <GalleryView
      gallery={gallery}
      photos={photos || []}
      userId={user.id}
    />
  );
}

