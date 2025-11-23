'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Share2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import ShareGalleryModal from '@/components/galleries/ShareGalleryModal';
import type { Gallery } from '@memories/shared';

interface GalleryWithCover extends Gallery {
  coverImage?: string;
  photoCount?: number;
}

interface GalleryGridProps {
  galleries: GalleryWithCover[];
}

export default function GalleryGrid({ galleries }: GalleryGridProps) {
  const [shareModal, setShareModal] = useState<{ isOpen: boolean; galleryId: string; galleryName: string }>({
    isOpen: false,
    galleryId: '',
    galleryName: '',
  });

  const handleShare = (e: React.MouseEvent, galleryId: string, galleryName: string) => {
    e.preventDefault();
    e.stopPropagation();
    setShareModal({ isOpen: true, galleryId, galleryName });
  };

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {galleries.map((gallery) => (
          <Link key={gallery.id} href={`/galleries/${gallery.id}`}>
            <Card className="overflow-hidden hover:shadow-xl transition-all duration-300 cursor-pointer border-0 bg-white/95 backdrop-blur-sm group h-full">
              {/* Image container */}
              <div className="relative w-full h-48 sm:h-56 overflow-hidden bg-muted">
                {gallery.coverImage ? (
                  <img
                    src={gallery.coverImage}
                    alt={gallery.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-100 to-emerald-100">
                    <span className="text-blue-400/50 text-4xl font-bold">M</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
              </div>

              {/* Content */}
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3 mb-1">
                  <h3 className="font-semibold text-foreground text-lg line-clamp-2 group-hover:text-blue-600 transition-colors flex-1">
                    {gallery.name}
                  </h3>
                  <Button
                    onClick={(e) => handleShare(e, gallery.id, gallery.name)}
                    size="icon"
                    variant="ghost"
                    className="text-blue-600 hover:bg-blue-50 hover:text-blue-700 flex-shrink-0"
                  >
                    <Share2 className="w-5 h-5" />
                  </Button>
                </div>
                <p className="text-sm text-foreground/60">
                  {gallery.photoCount === 1 ? '1 photo' : `${gallery.photoCount || 0} photos`}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <ShareGalleryModal
        isOpen={shareModal.isOpen}
        onClose={() => setShareModal({ ...shareModal, isOpen: false })}
        galleryId={shareModal.galleryId}
        galleryName={shareModal.galleryName}
      />
    </>
  );
}
