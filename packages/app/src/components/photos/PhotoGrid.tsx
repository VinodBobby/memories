'use client';

import { useState, useMemo } from 'react';
import { Maximize2, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import FullscreenLightbox from '@/components/photos/FullscreenLightbox';
import type { Photo } from '@memories/shared';

interface PhotoGridProps {
  photos: Photo[];
  galleryId?: string;
  coverPhotoId?: string | null;
}

interface PhotoWithSrc extends Photo {
  src: string;
  aspectRatio: number;
  isCover?: boolean;
}

export default function PhotoGrid({ photos, galleryId, coverPhotoId }: PhotoGridProps) {
  const [lightboxPhoto, setLightboxPhoto] = useState<{ photoId: string; autoplay: boolean } | null>(null);

  const imageServiceUrl = useMemo(
    () => process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
    []
  );

  const cdnUrl = useMemo(() => process.env.NEXT_PUBLIC_CDN_URL, []);

  const photosWithSrc: PhotoWithSrc[] = useMemo(() => {
    return photos.map((photo) => {
      let src = '';
      if (cdnUrl && photo.webp_path) {
        src = `${cdnUrl}/processed/${photo.webp_path}`;
      } else if (photo.webp_path) {
        src = `${imageServiceUrl}/processed/${photo.webp_path}`;
      } else if (photo.storage_path) {
        src = `${imageServiceUrl}/${photo.storage_path}`;
      }

      // Calculate aspect ratio from width/height
      const aspectRatio = photo.width && photo.height ? photo.width / photo.height : 1;

      return {
        ...photo,
        src,
        aspectRatio,
        isCover: coverPhotoId ? photo.id === coverPhotoId : false,
      };
    });
  }, [photos, cdnUrl, imageServiceUrl, coverPhotoId]);

  if (photos.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-foreground/60">No photos in this gallery yet.</p>
      </div>
    );
  }

  const handleFullscreen = (photo: PhotoWithSrc) => {
    setLightboxPhoto({ photoId: photo.id, autoplay: false });
  };

  const handleAutoplay = (photo: PhotoWithSrc) => {
    setLightboxPhoto({ photoId: photo.id, autoplay: true });
  };

  const currentLightboxPhoto = lightboxPhoto
    ? photosWithSrc.find((p) => p.id === lightboxPhoto.photoId)
    : null;

  return (
    <>
      <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 space-y-4">
        {photosWithSrc.map((photo) => (
          <div
            key={photo.id}
            className="group relative break-inside-avoid overflow-hidden rounded-lg shadow-md hover:shadow-lg transition-shadow bg-muted"
          >
            <div className="relative w-full">
              <img
                src={photo.src || '/placeholder.svg'}
                alt={photo.original_filename}
                className="w-full h-auto object-cover group-hover:scale-105 transition-transform duration-300"
                style={{
                  aspectRatio: photo.aspectRatio || 1,
                }}
              />
              {photo.isCover && (
                <div className="absolute top-2 left-2 bg-blue-600 text-white text-xs font-semibold px-2 py-1 rounded">
                  Cover
                </div>
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center gap-2 flex-wrap px-2">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => handleFullscreen(photo)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity bg-white hover:bg-gray-100 text-slate-700"
                  title="Fullscreen"
                >
                  <Maximize2 className="w-4 h-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => handleAutoplay(photo)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity bg-white hover:bg-gray-100 text-slate-700"
                  title="Autoplay slideshow"
                >
                  <Play className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <p className="text-xs text-foreground/60 mt-2 px-2 pb-2 truncate text-center">
              {photo.original_filename}
            </p>
          </div>
        ))}
      </div>

      {lightboxPhoto && currentLightboxPhoto && (
        <FullscreenLightbox
          photos={photosWithSrc.map((p) => ({
            id: p.id,
            src: p.src,
            name: p.original_filename,
            isCover: p.isCover,
            aspectRatio: p.aspectRatio,
          }))}
          initialPhotoId={lightboxPhoto.photoId}
          onClose={() => setLightboxPhoto(null)}
          autoplay={lightboxPhoto.autoplay}
          onAutoplayToggle={(enabled) => {
            if (lightboxPhoto) {
              setLightboxPhoto({ ...lightboxPhoto, autoplay: enabled });
            }
          }}
        />
      )}
    </>
  );
}
