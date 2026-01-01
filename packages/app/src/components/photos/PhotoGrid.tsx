'use client';

import { useState, useMemo } from 'react';
import { Maximize2, Play, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import FullscreenLightbox from '@/components/photos/FullscreenLightbox';
import DeleteConfirmationModal from '@/components/common/DeleteConfirmationModal';
import ErrorDialog from '@/components/common/ErrorDialog';
import type { Photo } from '@memories/shared';
import { useRouter } from 'next/navigation';

interface PhotoGridProps {
  photos: Photo[];
  galleryId?: string;
  coverPhotoId?: string | null;
  currentUserId?: string; // Current viewer user id
  galleryOwnerId?: string; // Gallery owner user id
  userRole?: string | null; // Current user's role
  onPhotoDeleted?: () => void;
}

interface PhotoWithSrc extends Photo {
  src: string; // Thumbnail for grid view
  fullSizeSrc: string; // Full-size for fullscreen
  aspectRatio: number;
  isCover?: boolean;
}

export default function PhotoGrid({
  photos,
  galleryId,
  coverPhotoId,
  currentUserId,
  galleryOwnerId,
  userRole,
  onPhotoDeleted,
}: PhotoGridProps) {
  const [lightboxPhoto, setLightboxPhoto] = useState<{ photoId: string; autoplay: boolean } | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; photo: PhotoWithSrc | null }>({
    isOpen: false,
    photo: null,
  });
  const [error, setError] = useState<{ isOpen: boolean; message: string }>({ isOpen: false, message: '' });
  const router = useRouter();

  const imageServiceUrl = useMemo(
    () => process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
    []
  );

  const cdnUrl = useMemo(() => process.env.NEXT_PUBLIC_CDN_URL, []);

  const photosWithSrc: PhotoWithSrc[] = useMemo(() => {
    return photos.map((photo) => {
      // Use thumbnail for grid view (much smaller file size)
      let thumbnailSrc = '';
      if (cdnUrl && photo.thumbnail_path) {
        thumbnailSrc = `${cdnUrl}/processed/${photo.thumbnail_path}`;
      } else if (photo.thumbnail_path) {
        thumbnailSrc = `${imageServiceUrl}/processed/${photo.thumbnail_path}`;
      } else if (photo.webp_path) {
        // Fallback to webp if thumbnail not available
        thumbnailSrc = cdnUrl 
          ? `${cdnUrl}/processed/${photo.webp_path}`
          : `${imageServiceUrl}/processed/${photo.webp_path}`;
      } else if (photo.storage_path) {
        thumbnailSrc = `${imageServiceUrl}/${photo.storage_path}`;
      }

      // Full-size WebP for fullscreen view
      let fullSizeSrc = '';
      if (cdnUrl && photo.webp_path) {
        fullSizeSrc = `${cdnUrl}/processed/${photo.webp_path}`;
      } else if (photo.webp_path) {
        fullSizeSrc = `${imageServiceUrl}/processed/${photo.webp_path}`;
      } else if (photo.storage_path) {
        fullSizeSrc = `${imageServiceUrl}/${photo.storage_path}`;
      }

      // Calculate aspect ratio from width/height
      const aspectRatio = photo.width && photo.height ? photo.width / photo.height : 1;

      return {
        ...photo,
        src: thumbnailSrc, // Use thumbnail for grid
        fullSizeSrc, // Full-size for fullscreen
        aspectRatio,
        isCover: coverPhotoId ? photo.id === coverPhotoId : false,
      };
    });
  }, [photos, cdnUrl, imageServiceUrl, coverPhotoId]);

  if (photos.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">No media in this gallery yet.</p>
      </div>
    );
  }

  const handleFullscreen = (photo: PhotoWithSrc) => {
    setLightboxPhoto({ photoId: photo.id, autoplay: false });
  };

  const handleAutoplay = (photo: PhotoWithSrc) => {
    setLightboxPhoto({ photoId: photo.id, autoplay: true });
  };

  const handleDeleteClick = (photo: PhotoWithSrc, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeleteModal({ isOpen: true, photo });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.photo) return;

    const photoId = deleteModal.photo.id;
    setDeletingPhotoId(photoId);
    setDeleteModal({ isOpen: false, photo: null });

    try {
      const response = await fetch(`/api/photos/${photoId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        if (onPhotoDeleted) {
          onPhotoDeleted();
        } else {
          router.refresh();
        }
      } else {
        const errorData = await response.json();
        setError({ isOpen: true, message: errorData.error || 'Failed to delete media' });
      }
    } catch (error) {
      console.error('Error deleting media:', error);
      setError({ isOpen: true, message: 'Failed to delete media' });
    } finally {
      setDeletingPhotoId(null);
    }
  };

  // Check if user can delete photo (creator or admin)
  // Current user can delete their own photo; gallery owner can delete any photo in their gallery; admin can delete any
  const canDeletePhoto = (photo: Photo) => {
    if (!currentUserId) return false;
    
    const isPhotoCreator = photo.user_id === currentUserId;
    const isGalleryOwner = !!galleryOwnerId && currentUserId === galleryOwnerId;
    // User is admin (can delete any photo)
    const isAdmin = userRole === 'admin';
    
    return isPhotoCreator || isGalleryOwner || isAdmin;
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
                loading="lazy"
                decoding="async"
              />
              {photo.isCover && (
                <div className="absolute top-2 left-2 bg-primary text-primary-foreground text-xs font-semibold px-2 py-1 rounded">
                  Cover
                </div>
              )}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center gap-2 flex-wrap px-2">
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => handleFullscreen(photo)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity bg-card hover:bg-accent text-foreground"
                  title="Fullscreen"
                >
                  <Maximize2 className="w-4 h-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => handleAutoplay(photo)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity bg-card hover:bg-accent text-foreground"
                  title="Autoplay slideshow"
                >
                  <Play className="w-4 h-4" />
                </Button>
                {canDeletePhoto(photo) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={(e) => handleDeleteClick(photo, e)}
                    disabled={deletingPhotoId === photo.id}
                    className="opacity-0 group-hover:opacity-100 transition-opacity bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                    title="Delete media"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-2 px-2 pb-2 truncate text-center">
              {photo.original_filename}
            </p>
          </div>
        ))}
      </div>

      {lightboxPhoto && currentLightboxPhoto && (
        <FullscreenLightbox
          photos={photosWithSrc.map((p) => ({
            id: p.id,
            src: p.fullSizeSrc || p.src, // Use full-size for fullscreen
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

      <DeleteConfirmationModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, photo: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Media"
        description="Are you sure you want to delete this media?"
        itemName={deleteModal.photo?.original_filename}
        isLoading={deletingPhotoId === deleteModal.photo?.id}
      />
      <ErrorDialog
        isOpen={error.isOpen}
        onClose={() => setError({ isOpen: false, message: '' })}
        message={error.message}
      />
    </>
  );
}
