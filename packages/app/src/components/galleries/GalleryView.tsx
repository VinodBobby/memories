'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Share2, ImageIcon, Trash2 } from 'lucide-react';
import type { Gallery, Photo } from '@memories/shared';
import HeaderWithProfile from '@/components/layout/HeaderWithProfile';
import PhotoGrid from '@/components/photos/PhotoGrid';
import PhotoUploadArea from '@/components/photos/PhotoUploadArea';
import CoverPhotoSelector from '@/components/galleries/CoverPhotoSelector';
import ShareGalleryModal from '@/components/galleries/ShareGalleryModal';
import DeleteConfirmationModal from '@/components/common/DeleteConfirmationModal';
import { Button } from '@/components/ui/button';
import { getLocalStorageWithExpiry } from '@/lib/utils';

interface GalleryViewProps {
  gallery: Gallery;
  photos: Photo[];
  userId: string;
  initialCoverPhotoId?: string | null;
}

export default function GalleryView({
  gallery,
  photos,
  userId,
  initialCoverPhotoId,
}: GalleryViewProps) {
  const router = useRouter();
  const [showCoverSelector, setShowCoverSelector] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showUploadArea, setShowUploadArea] = useState(false);
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(initialCoverPhotoId || null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [deletingGallery, setDeletingGallery] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  useEffect(() => {
    // Get user role from localStorage (cached)
    const role = getLocalStorageWithExpiry('user_role');
    setUserRole(role);
    
    // Also fetch fresh role
    fetch('/api/users/roles')
      .then((res) => res.json())
      .then((data) => {
        if (data.role) {
          setUserRole(data.role);
        }
      })
      .catch(() => {
        // Silently fail
      });
  }, []);

  const imageServiceUrl = process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
  const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;

  const coverPhoto = useMemo(() => {
    if (coverPhotoId) {
      return photos.find((p) => p.id === coverPhotoId) || photos[0];
    }
    return photos[0];
  }, [photos, coverPhotoId]);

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
    return undefined;
  };

  const handleSelectCover = async (photoId: string) => {
    try {
      // Update gallery cover_photo_id in database
      const response = await fetch(`/api/galleries/${gallery.id}/cover`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ cover_photo_id: photoId }),
      });

      if (response.ok) {
        setCoverPhotoId(photoId);
        setShowCoverSelector(false);
        router.refresh();
      } else {
        alert('Failed to update cover photo');
      }
    } catch (error) {
      alert('Failed to update cover photo');
    }
  };

  const handlePhotosAdded = () => {
    setShowUploadArea(false);
    router.refresh();
  };

  const handleDeleteClick = () => {
    setShowDeleteModal(true);
  };

  const handleDeleteConfirm = async () => {
    setShowDeleteModal(false);
    setDeletingGallery(true);
    try {
      const response = await fetch(`/api/galleries/${gallery.id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        router.push('/galleries');
      } else {
        const error = await response.json();
        alert(error.error || 'Failed to delete gallery');
      }
    } catch (error) {
      console.error('Error deleting gallery:', error);
      alert('Failed to delete gallery');
    } finally {
      setDeletingGallery(false);
    }
  };

  // Check if user can delete gallery (creator or admin)
  const canDeleteGallery = gallery.user_id === userId || userRole === 'admin';

  const photosWithCover = photos.map((photo) => ({
    ...photo,
    isCover: photo.id === coverPhoto?.id,
    src: getPhotoUrl(photo),
  }));

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-emerald-50">
      <HeaderWithProfile title={gallery.name} showBackButton={true} onBackClick={() => router.push('/galleries')} />

      {/* Main content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Cover photo section */}
        <div className="mb-12">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold text-foreground">Gallery Cover</h2>
            <div className="flex gap-2">
              <Button
                onClick={() => setShowShareModal(true)}
                variant="outline"
                size="sm"
                className="text-blue-600 border-blue-200 hover:bg-blue-50 bg-transparent"
              >
                <Share2 className="w-4 h-4 mr-2" />
                <span className="hidden sm:inline">Share</span>
                <span className="sm:hidden">Share</span>
              </Button>
              {photos.length > 0 && (
                <Button
                  onClick={() => setShowCoverSelector(true)}
                  variant="outline"
                  size="sm"
                  className="text-blue-600 border-blue-200 hover:bg-blue-50"
                >
                  Change Cover
                </Button>
              )}
              {canDeleteGallery && (
                <Button
                  onClick={handleDeleteClick}
                  variant="outline"
                  size="sm"
                  disabled={deletingGallery}
                  className="text-red-600 border-red-200 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  <span className="hidden sm:inline">Delete</span>
                  <span className="sm:hidden">Delete</span>
                </Button>
              )}
            </div>
          </div>
          <div className="relative w-full h-64 sm:h-80 rounded-xl overflow-hidden shadow-lg bg-muted">
            {coverPhoto && getPhotoUrl(coverPhoto) ? (
              <img
                src={getPhotoUrl(coverPhoto)}
                alt="Gallery cover"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-100 to-emerald-100">
                <ImageIcon className="w-12 h-12 text-blue-400/50" />
              </div>
            )}
          </div>
        </div>

        {/* Photos section */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-semibold text-foreground">
              Photos ({photos.length})
            </h2>
            <Button
              onClick={() => setShowUploadArea(!showUploadArea)}
              className="bg-gradient-to-r from-blue-600 to-teal-500 hover:from-blue-700 hover:to-teal-600 text-white font-semibold"
            >
              {showUploadArea ? 'Cancel Upload' : 'Upload Photos'}
            </Button>
          </div>

          {/* Upload area */}
          {showUploadArea && (
            <div className="mb-6">
              <PhotoUploadArea
                galleryId={gallery.id}
                onPhotosAdded={handlePhotosAdded}
                onCancel={() => setShowUploadArea(false)}
              />
            </div>
          )}

          <PhotoGrid 
            photos={photos} 
            galleryId={gallery.id} 
            coverPhotoId={coverPhotoId}
            userId={gallery.user_id}
            userRole={userRole}
          />
        </div>
      </main>

      {/* Cover photo selector modal */}
      {showCoverSelector && (
        <CoverPhotoSelector
          photos={photosWithCover}
          onSelectCover={handleSelectCover}
          onClose={() => setShowCoverSelector(false)}
        />
      )}

      {/* Share gallery modal */}
      <ShareGalleryModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        galleryId={gallery.id}
        galleryName={gallery.name}
      />

      {/* Delete confirmation modal */}
      <DeleteConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={handleDeleteConfirm}
        title="Delete Gallery"
        description="Are you sure you want to delete this gallery? All photos in this gallery will also be deleted."
        itemName={gallery.name}
        isLoading={deletingGallery}
      />
    </div>
  );
}
