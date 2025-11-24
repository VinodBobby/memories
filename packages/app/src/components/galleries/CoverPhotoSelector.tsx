'use client';

import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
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

export default function CoverPhotoSelector({ photos, onSelectCover, onClose }: CoverPhotoSelectorProps) {
  const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;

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
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 flex items-center justify-between p-6 border-b border-blue-200/50 bg-white">
          <h2 className="text-xl font-bold text-foreground">Select Cover Photo</h2>
          <button onClick={onClose} className="text-foreground/50 hover:text-foreground transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {photos.map((photo) => (
              <button key={photo.id} onClick={() => onSelectCover(photo.id)} className="group relative">
                <div
                  className={`relative w-full h-32 sm:h-40 rounded-lg overflow-hidden ${
                    photo.isCover ? 'ring-2 ring-blue-500 shadow-lg' : 'hover:shadow-md transition-shadow'
                  }`}
                >
                  <img
                    src={getPhotoUrl(photo)}
                    alt={photo.original_filename}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  {photo.isCover && (
                    <div className="absolute inset-0 bg-blue-500/20 flex items-center justify-center">
                      <div className="text-white font-bold text-sm bg-blue-600 px-3 py-1 rounded">Current Cover</div>
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>

          <div className="mt-6 flex gap-3 pt-6 border-t border-blue-200/50">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1 border-2 border-blue-200 hover:bg-blue-50 h-10 bg-transparent"
            >
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}



