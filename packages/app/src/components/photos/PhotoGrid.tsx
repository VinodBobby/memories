'use client';

import { useState, useMemo, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { Maximize2, Play, Trash2, Film, CircleDot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import FullscreenLightbox from '@/components/photos/FullscreenLightbox';
import DeleteConfirmationModal from '@/components/common/DeleteConfirmationModal';
import ErrorDialog from '@/components/common/ErrorDialog';
import QueuedImage from '@/components/photos/QueuedImage';
import type { Photo } from '@memories/shared';
import { useRouter } from 'next/navigation';

const BATCH_SIZE = 50;
const MASONRY_GAP = 14;

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getLivePhotoKey(livePhotoId: string, filename: string, userId: string): string {
  const basename = filename.replace(/\.[^.]+$/, '').normalize('NFC').toLowerCase();
  return `${livePhotoId}:${userId}:${basename}`;
}

interface PhotoGridProps {
  photos: Photo[];
  galleryId?: string;
  coverPhotoId?: string | null;
  currentUserId?: string;
  galleryOwnerId?: string;
  userRole?: string | null;
  allowDownloads?: boolean;
  onPhotoDeleted?: () => void;
}

interface PhotoWithSrc extends Photo {
  src: string;
  fullSizeSrc: string;
  aspectRatio: number;
  isCover?: boolean;
  isVideo: boolean;
  videoSrc?: string;
  isLivePhoto: boolean;
  livePhotoVideoSrc?: string;
}

function estimatePhotoCardHeight(photo: PhotoWithSrc, columnWidth: number): number {
  if (columnWidth <= 0) return 0;
  return columnWidth / Math.max(photo.aspectRatio || 1, 0.2);
}

export default function PhotoGrid({
  photos,
  galleryId,
  coverPhotoId,
  currentUserId,
  galleryOwnerId,
  userRole,
  allowDownloads = false,
  onPhotoDeleted,
}: PhotoGridProps) {
  const [lightboxPhoto, setLightboxPhoto] = useState<{ photoId: string; autoplay: boolean } | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; photo: PhotoWithSrc | null }>({
    isOpen: false,
    photo: null,
  });
  const [error, setError] = useState<{ isOpen: boolean; message: string }>({ isOpen: false, message: '' });
  const [videoThumbErrors, setVideoThumbErrors] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const [columnCount, setColumnCount] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);
  const [photoHeights, setPhotoHeights] = useState<Record<string, number>>({});
  const masonryRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const imageServiceUrl = useMemo(
    () => process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
    []
  );

  const cdnUrl = useMemo(() => process.env.NEXT_PUBLIC_CDN_URL, []);

  const photosWithSrc: PhotoWithSrc[] = useMemo(() => {
    const livePhotoVideos = new Map<string, string>();
    const livePhotoStills = new Set<string>();

    photos.forEach((photo) => {
      const metadata = photo.metadata as Record<string, unknown> | undefined;
      const livePhotoId = typeof metadata?.live_photo_id === 'string' ? metadata.live_photo_id : null;
      const livePhotoKey = livePhotoId ? getLivePhotoKey(livePhotoId, photo.original_filename, photo.user_id) : null;
      const livePhotoRole = metadata?.live_photo_role;
      const isVideo = photo.media_type === 'video' ||
        metadata?.media_type === 'video' ||
        photo.mime_type?.startsWith('video/');

      if (livePhotoKey && livePhotoRole === 'still' && !isVideo) {
        livePhotoStills.add(livePhotoKey);
      }
      if (livePhotoKey && livePhotoRole === 'motion' && isVideo) {
        const videoPath = photo.video_path || (typeof metadata?.video_path === 'string' ? metadata.video_path : undefined);
        if (videoPath && !livePhotoVideos.has(livePhotoKey)) {
          livePhotoVideos.set(livePhotoKey, videoPath);
        }
      }
    });

    return photos
      .filter((photo) => {
        const metadata = photo.metadata as Record<string, unknown> | undefined;
        const livePhotoId = typeof metadata?.live_photo_id === 'string' ? metadata.live_photo_id : null;
        const livePhotoKey = livePhotoId ? getLivePhotoKey(livePhotoId, photo.original_filename, photo.user_id) : null;
        return !(metadata?.live_photo_role === 'motion' && livePhotoKey && livePhotoStills.has(livePhotoKey));
      })
      .map((photo) => {
        const metadata = photo.metadata as Record<string, unknown> | undefined;
        const isVideo = photo.media_type === 'video' ||
          metadata?.media_type === 'video' ||
          photo.mime_type?.startsWith('video/');
        const livePhotoId = typeof metadata?.live_photo_id === 'string' ? metadata.live_photo_id : null;
        const livePhotoKey = livePhotoId
          ? getLivePhotoKey(livePhotoId, photo.original_filename, photo.user_id)
          : null;
        const pairedVideoPath =
          !isVideo && metadata?.live_photo_role === 'still' && livePhotoKey
            ? livePhotoVideos.get(livePhotoKey)
            : undefined;
        const livePhotoVideoSrc = pairedVideoPath
          ? cdnUrl
            ? `${cdnUrl}/videos/${pairedVideoPath}`
            : `${imageServiceUrl}/videos/${pairedVideoPath}`
          : undefined;

        let thumbnailSrc = '';
        const thumbBase = isVideo ? 'videos' : 'processed';
        if (cdnUrl && photo.thumbnail_path) {
          thumbnailSrc = `${cdnUrl}/${thumbBase}/${photo.thumbnail_path}`;
        } else if (photo.thumbnail_path) {
          thumbnailSrc = `${imageServiceUrl}/${thumbBase}/${photo.thumbnail_path}`;
        } else if (photo.webp_path) {
          thumbnailSrc = cdnUrl
            ? `${cdnUrl}/processed/${photo.webp_path}`
            : `${imageServiceUrl}/processed/${photo.webp_path}`;
        } else if (photo.storage_path) {
          thumbnailSrc = `${imageServiceUrl}/${photo.storage_path}`;
        }

        let fullSizeSrc = '';
        if (!isVideo) {
          if (cdnUrl && photo.webp_path) {
            fullSizeSrc = `${cdnUrl}/processed/${photo.webp_path}`;
          } else if (photo.webp_path) {
            fullSizeSrc = `${imageServiceUrl}/processed/${photo.webp_path}`;
          } else if (photo.storage_path) {
            fullSizeSrc = `${imageServiceUrl}/${photo.storage_path}`;
          }
        }

        let videoSrc: string | undefined;
        if (isVideo) {
          const videoPath = photo.video_path || (typeof metadata?.video_path === 'string' ? metadata.video_path : undefined);
          if (videoPath) {
            videoSrc = cdnUrl
              ? `${cdnUrl}/videos/${videoPath}`
              : `${imageServiceUrl}/videos/${videoPath}`;
          }
        }

        const aspectRatio = photo.width && photo.height ? photo.width / photo.height : 1;
        const duration = photo.duration || (typeof metadata?.duration === 'number' ? metadata.duration : undefined);

        return {
          ...photo,
          src: thumbnailSrc,
          fullSizeSrc,
          aspectRatio,
          isCover: coverPhotoId ? photo.id === coverPhotoId : false,
          isVideo,
          videoSrc,
          isLivePhoto: !!livePhotoVideoSrc,
          livePhotoVideoSrc,
          duration,
        };
      });
  }, [photos, cdnUrl, imageServiceUrl, coverPhotoId]);

  // Reset visible count when the photo list changes (new gallery loaded)
  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [photos]);

  useLayoutEffect(() => {
    const getColumnCount = () => {
      if (window.innerWidth >= 1280) return 4;
      if (window.innerWidth >= 1024) return 3;
      if (window.innerWidth >= 640) return 2;
      return 1;
    };

    const updateColumnCount = () => {
      const nextColumnCount = getColumnCount();
      setColumnCount((currentColumnCount) =>
        currentColumnCount === nextColumnCount ? currentColumnCount : nextColumnCount
      );
    };

    updateColumnCount();
    window.addEventListener('resize', updateColumnCount);
    return () => window.removeEventListener('resize', updateColumnCount);
  }, []);

  useLayoutEffect(() => {
    const element = masonryRef.current;
    if (!element) return;

    const updateContainerWidth = () => {
      setContainerWidth(element.clientWidth);
    };

    updateContainerWidth();
    const observer = new ResizeObserver(updateContainerWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const photoIds = new Set(photos.map((photo) => photo.id));
    setPhotoHeights((currentHeights) => {
      let changed = false;
      const nextHeights: Record<string, number> = {};

      Object.entries(currentHeights).forEach(([photoId, height]) => {
        if (photoIds.has(photoId)) {
          nextHeights[photoId] = height;
        } else {
          changed = true;
        }
      });

      return changed ? nextHeights : currentHeights;
    });
  }, [photos]);

  // Progressive rendering: observe a sentinel element at the bottom
  // and load the next batch when the user scrolls near it
  const loadMore = useCallback(() => {
    setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, photosWithSrc.length));
  }, [photosWithSrc.length]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: '600px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore]);

  const visiblePhotos = useMemo(
    () => photosWithSrc.slice(0, visibleCount),
    [photosWithSrc, visibleCount]
  );

  const columnWidth = useMemo(() => {
    if (containerWidth <= 0) return 0;
    return (containerWidth - MASONRY_GAP * (columnCount - 1)) / columnCount;
  }, [containerWidth, columnCount]);

  const masonryLayout = useMemo(() => {
    const columnHeights = Array.from({ length: columnCount }, () => 0);
    const items = visiblePhotos.map((photo) => {
      let shortestColumnIndex = 0;

      for (let index = 1; index < columnHeights.length; index += 1) {
        if (columnHeights[index] < columnHeights[shortestColumnIndex]) {
          shortestColumnIndex = index;
        }
      }

      const height = photoHeights[photo.id] ?? estimatePhotoCardHeight(photo, columnWidth);
      const item = {
        photo,
        left: shortestColumnIndex * (columnWidth + MASONRY_GAP),
        top: columnHeights[shortestColumnIndex],
        width: columnWidth,
      };

      columnHeights[shortestColumnIndex] += height + MASONRY_GAP;
      return item;
    });

    const tallestColumn = Math.max(...columnHeights, 0);
    return {
      items,
      height: tallestColumn > 0 ? tallestColumn - MASONRY_GAP : 0,
    };
  }, [visiblePhotos, columnCount, columnWidth, photoHeights]);

  const hasMore = visibleCount < photosWithSrc.length;

  const handlePhotoHeightChange = useCallback((photoId: string, height: number) => {
    setPhotoHeights((currentHeights) => {
      const currentHeight = currentHeights[photoId];
      if (currentHeight !== undefined && Math.abs(currentHeight - height) < 0.5) {
        return currentHeights;
      }
      return { ...currentHeights, [photoId]: height };
    });
  }, []);

  const handleVideoThumbError = useCallback((photoId: string) => {
    setVideoThumbErrors((prev) => {
      if (prev.has(photoId)) return prev;
      const next = new Set(prev);
      next.add(photoId);
      return next;
    });
  }, []);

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

  const handleLightboxClose = useCallback(() => {
    setLightboxPhoto(null);
  }, []);

  const handleLightboxAutoplayToggle = useCallback((enabled: boolean) => {
    setLightboxPhoto((current) => (
      current ? { ...current, autoplay: enabled } : current
    ));
  }, []);

  if (photos.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">No media in this gallery yet.</p>
      </div>
    );
  }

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

  const canDeletePhoto = (photo: Photo) => {
    if (!currentUserId) return false;
    const isPhotoCreator = photo.user_id === currentUserId;
    const isGalleryOwner = !!galleryOwnerId && currentUserId === galleryOwnerId;
    const isAdmin = userRole === 'admin';
    return isPhotoCreator || isGalleryOwner || isAdmin;
  };

  const currentLightboxPhoto = lightboxPhoto
    ? photosWithSrc.find((p) => p.id === lightboxPhoto.photoId)
    : null;

  return (
    <>
      <div
        ref={masonryRef}
        className="relative w-full"
        style={{ height: masonryLayout.height }}
      >
        {masonryLayout.items.map(({ photo, left, top, width }) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            canDelete={canDeletePhoto(photo)}
            deletingPhotoId={deletingPhotoId}
            videoThumbError={videoThumbErrors.has(photo.id)}
            style={{
              left,
              top,
              width,
            }}
            onAutoplay={handleAutoplay}
            onDeleteClick={handleDeleteClick}
            onFullscreen={handleFullscreen}
            onHeightChange={handlePhotoHeightChange}
            onVideoThumbError={handleVideoThumbError}
          />
        ))}
      </div>

      {hasMore && (
        <div ref={sentinelRef} className="w-full py-8 flex justify-center">
          <p className="text-sm text-muted-foreground">
            Showing {visibleCount} of {photosWithSrc.length} items
          </p>
        </div>
      )}

      {lightboxPhoto && currentLightboxPhoto && (
        <FullscreenLightbox
          photos={photosWithSrc.map((p) => ({
            id: p.id,
            src: p.fullSizeSrc || p.src,
            name: p.original_filename,
            isCover: p.isCover,
            aspectRatio: p.aspectRatio,
            isVideo: p.isVideo,
            videoSrc: p.videoSrc,
            isLivePhoto: p.isLivePhoto,
            livePhotoVideoSrc: p.livePhotoVideoSrc,
          }))}
          initialPhotoId={lightboxPhoto.photoId}
          onClose={handleLightboxClose}
          autoplay={lightboxPhoto.autoplay}
          allowDownloads={allowDownloads}
          onAutoplayToggle={handleLightboxAutoplayToggle}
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

interface PhotoCardProps {
  photo: PhotoWithSrc;
  canDelete: boolean;
  deletingPhotoId: string | null;
  videoThumbError: boolean;
  style: {
    left: number;
    top: number;
    width: number;
  };
  onAutoplay: (photo: PhotoWithSrc) => void;
  onDeleteClick: (photo: PhotoWithSrc, e: React.MouseEvent) => void;
  onFullscreen: (photo: PhotoWithSrc) => void;
  onHeightChange: (photoId: string, height: number) => void;
  onVideoThumbError: (photoId: string) => void;
}

function PhotoCard({
  photo,
  canDelete,
  deletingPhotoId,
  videoThumbError,
  style,
  onAutoplay,
  onDeleteClick,
  onFullscreen,
  onHeightChange,
  onVideoThumbError,
}: PhotoCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = cardRef.current;
    if (!element) return;

    const updateHeight = () => {
      onHeightChange(photo.id, element.getBoundingClientRect().height);
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(element);
    return () => observer.disconnect();
  }, [photo.id, onHeightChange]);

  return (
    <div
      ref={cardRef}
      className="group absolute overflow-hidden rounded-md bg-muted"
      style={{
        left: style.left,
        top: style.top,
        width: style.width,
      }}
    >
      <div className="relative w-full">
        {photo.isVideo && (!photo.src || videoThumbError) ? (
          <div
            className="w-full h-auto flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-white/80"
            style={{ aspectRatio: photo.aspectRatio || 1 }}
            role="img"
            aria-label={photo.original_filename}
          >
            <Play className="w-12 h-12 opacity-80" fill="currentColor" />
          </div>
        ) : (
          <QueuedImage
            src={photo.src || '/placeholder.svg'}
            alt={photo.original_filename}
            priority={photo.isVideo ? 0 : 10}
            className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.02] transition-transform duration-300"
            style={{
              aspectRatio: photo.aspectRatio || 1,
            }}
            onError={photo.isVideo ? () => onVideoThumbError(photo.id) : undefined}
          />
        )}
        {photo.isCover && (
          <div className="absolute top-2 left-2 bg-primary text-primary-foreground text-xs font-semibold px-2 py-1 rounded">
            Cover
          </div>
        )}
        {photo.isVideo && (
          <div className="absolute top-2 right-2 bg-black/70 text-white text-xs font-medium px-2 py-1 rounded flex items-center gap-1">
            <Film className="w-3 h-3" />
            {photo.duration ? formatDuration(photo.duration) : 'Video'}
          </div>
        )}
        {photo.isLivePhoto && (
          <div className="absolute top-2 right-2 bg-black/70 text-white text-xs font-medium px-2 py-1 rounded flex items-center gap-1">
            <CircleDot className="w-3 h-3" />
            Live
          </div>
        )}
        <button
          type="button"
          className="absolute inset-0 z-10 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white active:bg-black/10"
          onClick={() => onFullscreen(photo)}
          aria-label={`${photo.isVideo || photo.isLivePhoto ? 'Play' : 'View'} ${photo.original_filename}`}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-lg:opacity-100 [@media(hover:none)]:opacity-100 [@media(pointer:coarse)]:opacity-100">
          <p className="absolute inset-x-0 bottom-0 px-3 pb-3 text-xs font-medium text-white truncate max-lg:hidden [@media(hover:none)]:hidden [@media(pointer:coarse)]:hidden">
            {photo.original_filename}
          </p>
        </div>
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 bg-black/0 px-2 transition-colors max-lg:items-end max-lg:justify-end max-lg:gap-1.5 max-lg:p-2 [@media(hover:none)]:items-end [@media(hover:none)]:justify-end [@media(hover:none)]:gap-1.5 [@media(hover:none)]:p-2 [@media(pointer:coarse)]:items-end [@media(pointer:coarse)]:justify-end [@media(pointer:coarse)]:gap-1.5 [@media(pointer:coarse)]:p-2">
          {canDelete && (
            <Button
              size="icon"
              variant="outline"
              onClick={(e) => onDeleteClick(photo, e)}
              disabled={deletingPhotoId === photo.id}
              className="pointer-events-auto lg:h-11 lg:w-11 h-8 w-8 border-destructive bg-destructive/90 text-destructive-foreground shadow-lg shadow-black/30 opacity-0 transition-opacity hover:bg-destructive hover:text-destructive-foreground group-hover:opacity-75 group-focus-within:opacity-75 max-lg:opacity-75 [@media(hover:none)]:opacity-75 [@media(pointer:coarse)]:opacity-75"
              title="Delete media"
              aria-label={`Delete ${photo.original_filename}`}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          )}
          <Button
            size="icon"
            variant="outline"
            onClick={() => onAutoplay(photo)}
            className="pointer-events-auto lg:h-11 lg:w-11 h-8 w-8 border-white/50 bg-black/80 text-white shadow-lg shadow-black/30 opacity-0 transition-opacity hover:bg-black/90 hover:text-white group-hover:opacity-75 group-focus-within:opacity-75 max-lg:opacity-75 [@media(hover:none)]:opacity-75 [@media(pointer:coarse)]:opacity-75"
            title="Autoplay slideshow"
            aria-label={`Start slideshow from ${photo.original_filename}`}
          >
            <Play className="w-4 h-4" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            onClick={() => onFullscreen(photo)}
            className="pointer-events-auto lg:h-11 lg:w-11 h-8 w-8 border-white/50 bg-black/80 text-white shadow-lg shadow-black/30 opacity-0 transition-opacity hover:bg-black/90 hover:text-white group-hover:opacity-75 group-focus-within:opacity-75 max-lg:opacity-75 [@media(hover:none)]:opacity-75 [@media(pointer:coarse)]:opacity-75"
            title="View fullscreen"
            aria-label={`View ${photo.original_filename} fullscreen`}
          >
            <Maximize2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
