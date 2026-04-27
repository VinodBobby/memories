'use client';

import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import QueuedImage from '@/components/photos/QueuedImage';
import type { Photo } from '@memories/shared';

interface PhotoWithCover extends Photo {
  isCover?: boolean;
  src?: string;
}

interface CoverPhotoSelectorProps {
  photos: PhotoWithCover[];
  onSelectCover: (photoId: string) => void;
  onClose: () => void;
}

function isVideoPhoto(photo: Photo): boolean {
  return (
    photo.media_type === 'video' ||
    (photo.metadata as Record<string, unknown> | null)?.media_type === 'video' ||
    !!photo.mime_type?.startsWith('video/')
  );
}

export default function CoverPhotoSelector({ photos, onSelectCover, onClose }: CoverPhotoSelectorProps) {
  const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;

  const imagePhotos = photos.filter((photo) => !isVideoPhoto(photo));

  const getPhotoUrl = (photo: Photo) => {
    if (cdnUrl && photo.webp_path) {
      return `${cdnUrl}/processed/${photo.webp_path}`;
    }
    if (photo.webp_path) {
      return `${imageServiceUrl}/processed/${photo.webp_path}`;
    }
    if (photo.storage_path) {
      return `${imageServiceUrl}/${photo.storage_path}`;
    }
    return '/placeholder.svg';
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-border">
        <div className="sticky top-0 flex items-center justify-between p-6 border-b border-border bg-card">
          <h2 className="text-xl font-bold text-foreground">Select Cover Photo</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6">
          {imagePhotos.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No photos available. Upload a photo to use as the gallery cover.
            </p>
          ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {imagePhotos.map((photo) => (
              <button key={photo.id} onClick={() => onSelectCover(photo.id)} className="group relative">
                <div
                  className={`relative w-full h-32 sm:h-40 rounded-lg overflow-hidden ${
                    photo.isCover ? 'ring-2 ring-primary shadow-lg' : 'hover:shadow-md transition-shadow'
                  }`}
                >
                  <QueuedImage
                    src={getPhotoUrl(photo)}
                    alt={photo.original_filename}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    rootMargin="100px 0px"
                  />
                  {photo.isCover && (
                    <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                      <div className="text-primary-foreground font-bold text-sm bg-primary px-3 py-1 rounded">Current Cover</div>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
          )}

          <div className="mt-6 flex gap-3 pt-6 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1"
            >
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}



