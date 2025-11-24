'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Share2, Trash2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import ShareGalleryModal from '@/components/galleries/ShareGalleryModal';
import DeleteConfirmationModal from '@/components/common/DeleteConfirmationModal';
import type { Gallery } from '@memories/shared';

interface GalleryWithCover extends Gallery {
  coverImage?: string;
  photoCount?: number;
}

interface GalleryGridProps {
  galleries: GalleryWithCover[];
  userRole?: string | null;
  currentUserId?: string | null;
}

export default function GalleryGrid({ galleries, userRole, currentUserId }: GalleryGridProps) {
  const [shareModal, setShareModal] = useState<{ isOpen: boolean; galleryId: string; galleryName: string }>({
    isOpen: false,
    galleryId: '',
    galleryName: '',
  });
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; gallery: GalleryWithCover | null }>({
    isOpen: false,
    gallery: null,
  });
  const [deletingGalleryId, setDeletingGalleryId] = useState<string | null>(null);
  const router = useRouter();

  const handleShare = (e: React.MouseEvent, galleryId: string, galleryName: string) => {
    e.preventDefault();
    e.stopPropagation();
    setShareModal({ isOpen: true, galleryId, galleryName });
  };

  const handleDeleteClick = (gallery: GalleryWithCover, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDeleteModal({ isOpen: true, gallery });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.gallery) return;

    const galleryId = deleteModal.gallery.id;
    setDeletingGalleryId(galleryId);
    setDeleteModal({ isOpen: false, gallery: null });

    try {
      const response = await fetch(`/api/galleries/${galleryId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        router.refresh();
      } else {
        const error = await response.json();
        alert(error.error || 'Failed to delete gallery');
      }
    } catch (error) {
      console.error('Error deleting gallery:', error);
      alert('Failed to delete gallery');
    } finally {
      setDeletingGalleryId(null);
    }
  };

  // Check if user can delete gallery (creator or admin)
  const canDeleteGallery = (gallery: Gallery) => {
    if (!currentUserId) return false;
    
    // User is creator
    const isCreator = gallery.user_id === currentUserId;
    // User is admin (can delete any gallery)
    const isAdmin = userRole === 'admin';
    
    return isCreator || isAdmin;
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
                  <div className="flex gap-1 flex-shrink-0">
                    <Button
                      onClick={(e) => handleShare(e, gallery.id, gallery.name)}
                      size="icon"
                      variant="ghost"
                      className="text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Share2 className="w-5 h-5" />
                    </Button>
                    {canDeleteGallery(gallery) && (
                      <Button
                        onClick={(e) => handleDeleteClick(gallery, e)}
                        size="icon"
                        variant="ghost"
                        disabled={deletingGalleryId === gallery.id}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        title="Delete gallery"
                      >
                        <Trash2 className="w-5 h-5" />
                      </Button>
                    )}
                  </div>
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

      <DeleteConfirmationModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, gallery: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Gallery"
        description="Are you sure you want to delete this gallery? All photos in this gallery will also be deleted."
        itemName={deleteModal.gallery?.name}
        isLoading={deletingGalleryId === deleteModal.gallery?.id}
      />
    </>
  );
}
