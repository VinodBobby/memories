import Link from 'next/link';
import type { Gallery, Photo } from '@memories/shared';
import dynamic from 'next/dynamic';
import AppLayout from '@/components/layout/AppLayout';

const PhotoGrid = dynamic(() => import('@/components/photos/PhotoGrid'), {
  loading: () => <div className="text-center py-12">Loading photos...</div>,
});

const UploadPhotoButton = dynamic(
  () => import('@/components/photos/UploadPhotoButton'),
  { ssr: false }
);

interface GalleryViewProps {
  gallery: Gallery;
  photos: Photo[];
  userId: string;
}

export default function GalleryView({
  gallery,
  photos,
  userId,
}: GalleryViewProps) {
  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <Link
            href="/galleries"
            className="text-indigo-600 hover:text-indigo-700 mb-4 inline-block"
          >
            ← Back to Galleries
          </Link>
          <div className="flex justify-between items-start mt-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">
                {gallery.name}
              </h1>
              {gallery.description && (
                <p className="text-gray-600 mt-2">{gallery.description}</p>
              )}
              {gallery.event_date && (
                <p className="text-gray-500 text-sm mt-2">
                  {new Date(gallery.event_date).toLocaleDateString()}
                </p>
              )}
            </div>
            <UploadPhotoButton galleryId={gallery.id} />
          </div>
        </div>
        <PhotoGrid photos={photos} galleryId={gallery.id} />
      </div>
    </AppLayout>
  );
}

