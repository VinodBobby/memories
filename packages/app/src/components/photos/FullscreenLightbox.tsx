'use client';

import { useState, useEffect, useRef } from 'react';
import { X, ChevronLeft, ChevronRight, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Photo {
  id: string;
  src: string;
  name: string;
  isCover?: boolean;
  aspectRatio?: number;
  isVideo?: boolean;
  videoSrc?: string;
}

interface FullscreenLightboxProps {
  photos: Photo[];
  initialPhotoId: string;
  onClose: () => void;
  autoplay?: boolean;
  allowDownloads?: boolean;
  onAutoplayToggle?: (enabled: boolean) => void;
}

// Fullscreen API helpers with cross-browser support
function requestFullscreen(element: HTMLElement): Promise<void> {
  if (element.requestFullscreen) {
    return element.requestFullscreen();
  }
  const webkitElement = element as HTMLElement & { webkitRequestFullscreen?: () => Promise<void>; webkitEnterFullscreen?: () => Promise<void> };
  if (webkitElement.webkitRequestFullscreen) {
    return webkitElement.webkitRequestFullscreen();
  }
  // iOS Safari - video elements only
  if (webkitElement.webkitEnterFullscreen) {
    return webkitElement.webkitEnterFullscreen();
  }
  const mozElement = element as HTMLElement & { mozRequestFullScreen?: () => Promise<void> };
  if (mozElement.mozRequestFullScreen) {
    return mozElement.mozRequestFullScreen();
  }
  const msElement = element as HTMLElement & { msRequestFullscreen?: () => Promise<void> };
  if (msElement.msRequestFullscreen) {
    return msElement.msRequestFullscreen();
  }
  return Promise.reject(new Error('Fullscreen API not supported'));
}

function exitFullscreen(): Promise<void> {
  if (document.exitFullscreen) {
    return document.exitFullscreen();
  }
  const webkitDoc = document as Document & { webkitExitFullscreen?: () => Promise<void> };
  if (webkitDoc.webkitExitFullscreen) {
    return webkitDoc.webkitExitFullscreen();
  }
  const mozDoc = document as Document & { mozCancelFullScreen?: () => Promise<void> };
  if (mozDoc.mozCancelFullScreen) {
    return mozDoc.mozCancelFullScreen();
  }
  const msDoc = document as Document & { msExitFullscreen?: () => Promise<void> };
  if (msDoc.msExitFullscreen) {
    return msDoc.msExitFullscreen();
  }
  return Promise.reject(new Error('Fullscreen API not supported'));
}

function isFullscreen(): boolean {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    msFullscreenElement?: Element | null;
  };
  return !!(
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.mozFullScreenElement ||
    doc.msFullscreenElement
  );
}

function getDownloadUrl(photoId: string): string {
  const params = new URLSearchParams({ photoId });
  return `/api/media/download?${params.toString()}`;
}

export default function FullscreenLightbox({
  photos,
  initialPhotoId,
  onClose,
  autoplay = false,
  allowDownloads = false,
  onAutoplayToggle,
}: FullscreenLightboxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isIntentionallyClosingRef = useRef(false);
  const [currentIndex, setCurrentIndex] = useState(() => {
    const index = photos.findIndex((p) => p.id === initialPhotoId);
    return index >= 0 ? index : 0;
  });
  const [isAutoplay, setIsAutoplay] = useState(autoplay);
  const [isFullscreenMode, setIsFullscreenMode] = useState(false);
  const [isVideoLoading, setIsVideoLoading] = useState(false);

  const currentPhoto = photos[currentIndex];
  const downloadSrc = currentPhoto?.isVideo ? currentPhoto.videoSrc : currentPhoto?.src;

  // Request fullscreen on mount
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const enterFullscreen = async () => {
      try {
        await requestFullscreen(container);
        setIsFullscreenMode(true);
      } catch (error) {
        // Fullscreen not supported or user denied - continue with modal mode
        setIsFullscreenMode(false);
      }
    };

    enterFullscreen();

    // Listen for fullscreen changes
    const handleFullscreenChange = () => {
      const fullscreen = isFullscreen();
      setIsFullscreenMode(fullscreen);
      if (!fullscreen && !isIntentionallyClosingRef.current) {
        // User exited fullscreen (ESC key, etc.) - close the lightbox
        // Only close if we're not intentionally closing (to prevent accidental closes)
        onClose();
      }
      // Reset the flag after a short delay
      if (isIntentionallyClosingRef.current) {
        setTimeout(() => {
          isIntentionallyClosingRef.current = false;
        }, 100);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);

      // Exit fullscreen on unmount
      if (isFullscreen()) {
        exitFullscreen().catch(() => {
          // Ignore errors when exiting fullscreen
        });
      }
    };
  }, [onClose]);

  // Autoplay effect - skip videos during slideshow (they play on their own)
  useEffect(() => {
    if (!isAutoplay || photos.length === 0) return;
    if (currentPhoto?.isVideo) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % photos.length);
    }, 3000);

    return () => clearInterval(interval);
  }, [isAutoplay, photos.length, currentPhoto?.isVideo]);

  const handleNext = () => {
    setCurrentIndex((prev) => (prev + 1) % photos.length);
  };

  const handlePrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + photos.length) % photos.length);
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Exit fullscreen first, then close
        if (isFullscreen()) {
          exitFullscreen().then(() => onClose()).catch(() => onClose());
        } else {
          onClose();
        }
      }
      if (e.key === 'ArrowLeft') {
        handlePrevious();
      }
      if (e.key === 'ArrowRight') {
        handleNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrevious, onClose]);

  const handleClose = async () => {
    isIntentionallyClosingRef.current = true;
    if (isFullscreen()) {
      try {
        await exitFullscreen();
      } catch {
        // Ignore errors
      }
    }
    onClose();
  };

  const handleVideoEnded = () => {
    if (!isAutoplay || photos.length === 0) {
      return;
    }
    handleNext();
  };

  if (!currentPhoto) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 bg-black z-[9999] flex flex-col items-center justify-center"
      style={{
        // Ensure fullscreen styling
        width: '100vw',
        height: '100vh',
      }}
    >
      {/* Close button */}
      <Button
        size="icon"
        variant="ghost"
        onClick={handleClose}
        className="absolute top-4 right-4 text-white hover:bg-white/20 z-50"
        aria-label="Close fullscreen"
      >
        <X className="w-6 h-6" />
      </Button>

      {allowDownloads && downloadSrc && (
        <Button
          asChild
          size="icon"
          variant="ghost"
          className="absolute top-4 right-16 h-9 w-9 bg-black/35 text-white hover:bg-black/55 z-50"
          aria-label="Download media"
          title="Download"
        >
          <a
            href={getDownloadUrl(currentPhoto.id)}
            onClick={(e) => e.stopPropagation()}
          >
            <Download className="w-5 h-5 drop-shadow" />
          </a>
        </Button>
      )}

      {/* Main media */}
      <div
        className="absolute inset-0 flex items-center justify-center w-full h-full overflow-hidden"
      >
        {currentPhoto.isVideo && currentPhoto.videoSrc ? (
          <>
            <video
              key={currentPhoto.id}
              src={currentPhoto.videoSrc}
              controls
              autoPlay
              className="object-contain"
              style={{
                width: '100vw',
                height: '100vh',
                objectFit: 'contain',
              }}
              onLoadStart={() => setIsVideoLoading(true)}
              onWaiting={() => setIsVideoLoading(true)}
              onStalled={() => setIsVideoLoading(true)}
              onLoadedMetadata={() => setIsVideoLoading(false)}
              onCanPlay={() => setIsVideoLoading(false)}
              onPlaying={() => setIsVideoLoading(false)}
              onEnded={handleVideoEnded}
              onError={() => setIsVideoLoading(false)}
            />
            {isVideoLoading && (
              <div
                className="absolute inset-0 flex items-center justify-center pointer-events-none z-30"
                aria-live="polite"
                aria-label="Loading video"
              >
                <Loader2 className="w-12 h-12 text-white/90 animate-spin drop-shadow-lg" />
              </div>
            )}
          </>
        ) : (
          <img
            src={currentPhoto.src || '/placeholder.svg'}
            alt={currentPhoto.name}
            className="object-contain"
            style={{
              width: '100vw',
              height: '100vh',
              objectFit: 'contain',
            }}
            draggable={false}
          />
        )}
      </div>

      {/* Photo info and controls - overlaying the image */}
      <div className="absolute bottom-0 left-0 right-0 w-full pb-6 pt-12 flex flex-col items-center gap-4 bg-gradient-to-t from-black/80 via-black/60 to-transparent z-40">
        <p className="text-white/60 text-xs sm:text-sm">
          {currentIndex + 1} / {photos.length}
        </p>

        {/* Navigation and controls */}
        <div className="flex items-center justify-center gap-4 flex-wrap">
          <Button
            size="icon"
            variant="outline"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handlePrevious();
            }}
            className="bg-white/10 border-white/20 text-white hover:bg-white/20"
            aria-label="Previous photo"
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>

          <Button
            variant="outline"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const newAutoplay = !isAutoplay;
              setIsAutoplay(newAutoplay);
              onAutoplayToggle?.(newAutoplay);
            }}
            className="bg-white/10 border-white/20 text-white hover:bg-white/20"
            aria-label={isAutoplay ? 'Pause slideshow' : 'Play slideshow'}
          >
            {isAutoplay ? 'Pause' : 'Play'}
          </Button>

          <Button
            size="icon"
            variant="outline"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleNext();
            }}
            className="bg-white/10 border-white/20 text-white hover:bg-white/20"
            aria-label="Next photo"
          >
            <ChevronRight className="w-5 h-5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
