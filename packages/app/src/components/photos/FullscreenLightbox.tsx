'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, Download, ImageOff, Loader2, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Photo {
  id: string;
  src: string;
  name: string;
  isCover?: boolean;
  aspectRatio?: number;
  isVideo?: boolean;
  videoSrc?: string;
  isLivePhoto?: boolean;
  livePhotoVideoSrc?: string;
}

interface FullscreenLightboxProps {
  photos: Photo[];
  initialPhotoId: string;
  onClose: () => void;
  autoplay?: boolean;
  allowDownloads?: boolean;
  onAutoplayToggle?: (enabled: boolean) => void;
}

type ZoomState = {
  scale: number;
  x: number;
  y: number;
};

type GestureState =
  | {
      type: 'swipe';
      startTouchX: number;
      startTouchY: number;
    }
  | {
      type: 'pan';
      startTouchX: number;
      startTouchY: number;
      startX: number;
      startY: number;
    }
  | {
      type: 'pinch';
      startDistance: number;
      startMidX: number;
      startMidY: number;
      startScale: number;
      startX: number;
      startY: number;
    };

type MouseGesture =
  | {
      type: 'swipe';
      startX: number;
      startY: number;
    }
  | {
      type: 'pan';
      startX: number;
      startY: number;
      startZoomX: number;
      startZoomY: number;
    };

const MIN_ZOOM = 1;
const DOUBLE_TAP_ZOOM = 2;
const MAX_ZOOM = 4;
const DOUBLE_TAP_DELAY_MS = 300;
const SWIPE_TRIGGER_DISTANCE_PX = 48;
const TOUCH_MOVE_TOLERANCE_PX = 8;
const IMAGE_LOAD_TIMEOUT_MS = 12_000;
const IMAGE_TRANSITION_DURATION_MS = 1500;
const IMAGE_TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const AUTOPLAY_INTERVAL_MS = 3_000;
const AUTOPLAY_FAILURE_DELAY_MS = 700;

type ImageTransition = {
  fromIndex: number;
  toIndex: number;
  direction: 'next' | 'previous';
  fromFailure: boolean;
  isEntering: boolean;
  retryCount: number;
  phase: 'loading' | 'animating' | 'error';
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getTouchDistance(touches: React.TouchList): number {
  const first = touches[0];
  const second = touches[1];
  return Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY);
}

function getTouchMidpoint(touches: React.TouchList) {
  const first = touches[0];
  const second = touches[1];
  return {
    x: (first.clientX + second.clientX) / 2,
    y: (first.clientY + second.clientY) / 2,
  };
}

function clampZoomState(next: ZoomState): ZoomState {
  if (next.scale <= MIN_ZOOM) {
    return { scale: MIN_ZOOM, x: 0, y: 0 };
  }

  const maxX = (window.innerWidth * (next.scale - 1)) / 2;
  const maxY = (window.innerHeight * (next.scale - 1)) / 2;
  return {
    scale: next.scale,
    x: clamp(next.x, -maxX, maxX),
    y: clamp(next.y, -maxY, maxY),
  };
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

function getInitialPhotoIndex(photos: Photo[], photoId: string): number {
  const index = photos.findIndex((photo) => photo.id === photoId);
  return index >= 0 ? index : 0;
}

function isInteractiveTouchTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('button, a, video'));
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
  const [currentIndex, setCurrentIndex] = useState(() => getInitialPhotoIndex(photos, initialPhotoId));
  const [displayedIndex, setDisplayedIndex] = useState(() => getInitialPhotoIndex(photos, initialPhotoId));
  const [isAutoplay, setIsAutoplay] = useState(autoplay);
  const [isFullscreenMode, setIsFullscreenMode] = useState(false);
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [imageLoadState, setImageLoadState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [imageRetryCount, setImageRetryCount] = useState(0);
  const [imageTransition, setImageTransition] = useState<ImageTransition | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [zoom, setZoom] = useState<ZoomState>({ scale: MIN_ZOOM, x: 0, y: 0 });
  const [isGestureActive, setIsGestureActive] = useState(false);
  const zoomRef = useRef<ZoomState>({ scale: MIN_ZOOM, x: 0, y: 0 });
  const gestureRef = useRef<GestureState | null>(null);
  const mouseGestureRef = useRef<MouseGesture | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const didPinchRef = useRef(false);
  const didMoveRef = useRef(false);
  const preloadedImagesRef = useRef<Map<string, Promise<void>>>(new Map());
  const videoRef = useRef<HTMLVideoElement>(null);

  const currentPhoto = photos[currentIndex];
  const displayedPhoto = photos[displayedIndex];
  const displayedPhotoId = displayedPhoto?.id;
  const displayedPhotoSrc = displayedPhoto?.src;
  const isDisplayingStillImage = !!displayedPhoto && !displayedPhoto.isVideo && !displayedPhoto.isLivePhoto;
  const downloadSrc = currentPhoto?.isVideo ? currentPhoto.videoSrc : currentPhoto?.src;
  const isCurrentPhotoLoaded = !imageTransition && imageLoadState === 'loaded';
  const isCurrentPhotoFailed = (!imageTransition && imageLoadState === 'error') || imageTransition?.phase === 'error';

  const playVideo = useCallback((video: HTMLVideoElement) => {
    // Set these properties before calling play(). Safari, especially in Private
    // mode, checks the DOM properties when deciding whether muted autoplay is allowed.
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;

    void video.play().catch(() => {
      // Autoplay may still be blocked by the browser. The native controls remain
      // available so the user can start playback manually.
    });
  }, []);

  useEffect(() => {
    const playbackSrc = displayedPhoto?.isVideo
      ? displayedPhoto.videoSrc
      : displayedPhoto?.isLivePhoto
        ? displayedPhoto.livePhotoVideoSrc
        : undefined;
    if (!playbackSrc) return;

    const video = videoRef.current;
    if (!video) return;

    const attemptPlayback = () => playVideo(video);
    video.addEventListener('loadedmetadata', attemptPlayback);
    video.addEventListener('loadeddata', attemptPlayback);
    video.addEventListener('canplay', attemptPlayback);
    attemptPlayback();

    return () => {
      video.removeEventListener('loadedmetadata', attemptPlayback);
      video.removeEventListener('loadeddata', attemptPlayback);
      video.removeEventListener('canplay', attemptPlayback);
    };
  }, [displayedPhoto, playVideo]);

  useEffect(() => {
    setIsVideoPlaying(false);
  }, [displayedPhoto?.id]);

  const updateZoom = useCallback((next: ZoomState) => {
    const clamped = clampZoomState(next);
    zoomRef.current = clamped;
    setZoom(clamped);
  }, []);

  const resetZoom = useCallback(() => {
    updateZoom({ scale: MIN_ZOOM, x: 0, y: 0 });
  }, [updateZoom]);

  const preloadImage = useCallback((src: string) => {
    if (!src) return Promise.resolve();

    const existingPromise = preloadedImagesRef.current.get(src);
    if (existingPromise) return existingPromise;

    const promise = new Promise<void>((resolve) => {
      const image = new window.Image();
      let settled = false;
      let timeout: ReturnType<typeof setTimeout>;

      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve();
      };

      timeout = setTimeout(finish, IMAGE_LOAD_TIMEOUT_MS);
      image.decoding = 'async';
      image.loading = 'eager';
      image.onload = () => {
        if (typeof image.decode !== 'function') {
          finish();
          return;
        }

        void image.decode().catch(() => undefined).then(finish);
      };
      image.onerror = finish;
      image.src = src;
    });

    preloadedImagesRef.current.set(src, promise);
    return promise;
  }, []);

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

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotionPreference = () => setPrefersReducedMotion(mediaQuery.matches);

    updateMotionPreference();
    mediaQuery.addEventListener('change', updateMotionPreference);
    return () => mediaQuery.removeEventListener('change', updateMotionPreference);
  }, []);

  const navigate = useCallback((direction: 'next' | 'previous', animate = false) => {
    if (photos.length <= 1) return;

    const offset = direction === 'next' ? 1 : -1;
    const targetIndex = (currentIndex + offset + photos.length) % photos.length;
    const targetPhoto = photos[targetIndex];

    setCurrentIndex(targetIndex);
    setImageRetryCount(0);
    resetZoom();
    setIsGestureActive(false);
    gestureRef.current = null;
    lastTapRef.current = null;
    didPinchRef.current = false;

    if (
      !animate ||
      !displayedPhoto ||
      displayedPhoto.isVideo ||
      displayedPhoto.isLivePhoto ||
      targetPhoto?.isVideo ||
      targetPhoto?.isLivePhoto
    ) {
      setImageTransition(null);
      setDisplayedIndex(targetIndex);
      setImageLoadState(targetPhoto?.isVideo ? 'loaded' : 'loading');
      return;
    }

    setImageTransition({
      fromIndex: displayedIndex,
      toIndex: targetIndex,
      direction,
      fromFailure: imageTransition?.phase === 'error' || imageLoadState === 'error',
      isEntering: true,
      retryCount: 0,
      phase: 'loading',
    });
    setImageLoadState('loading');
  }, [currentIndex, displayedIndex, displayedPhoto, imageLoadState, imageTransition, photos, resetZoom]);

  const handleNext = useCallback((animate = true) => {
    navigate('next', animate);
  }, [navigate]);

  const handlePrevious = useCallback((animate = true) => {
    navigate('previous', animate);
  }, [navigate]);

  const pauseAutoplayForManualNavigation = useCallback(() => {
    if (!isAutoplay) return;
    setIsAutoplay(false);
    onAutoplayToggle?.(false);
  }, [isAutoplay, onAutoplayToggle]);

  useEffect(() => {
    if (!isAutoplay || photos.length <= 1 || !isCurrentPhotoLoaded || currentPhoto?.isVideo) return;

    const nextPhoto = photos[(currentIndex + 1) % photos.length];
    if (!nextPhoto?.isVideo) {
      void preloadImage(nextPhoto?.src ?? '');
    }
  }, [currentIndex, currentPhoto?.isVideo, isAutoplay, isCurrentPhotoLoaded, photos, preloadImage]);

  // Autoplay effect - wait for the next image before starting the slideshow transition.
  useEffect(() => {
    if (!isAutoplay || photos.length === 0) return;
    if (currentPhoto?.isVideo) return;

    if (isCurrentPhotoFailed) {
      const timeout = setTimeout(() => {
        handleNext(true);
      }, AUTOPLAY_FAILURE_DELAY_MS);

      return () => clearTimeout(timeout);
    }

    if (!isCurrentPhotoLoaded) return;

    let isActive = true;
    const nextPhoto = photos[(currentIndex + 1) % photos.length];
    const timeout = setTimeout(() => {
      const nextImageReady = nextPhoto?.isVideo
        ? Promise.resolve()
        : preloadImage(nextPhoto?.src ?? '');

      void nextImageReady.then(() => {
        if (isActive) handleNext(true);
      });
    }, AUTOPLAY_INTERVAL_MS);

    return () => {
      isActive = false;
      clearTimeout(timeout);
    };
  }, [
    currentIndex,
    handleNext,
    isAutoplay,
    isCurrentPhotoFailed,
    isCurrentPhotoLoaded,
    currentPhoto?.isVideo,
    photos,
    preloadImage,
  ]);

  useEffect(() => {
    if (!imageTransition?.isEntering) return;

    const frame = requestAnimationFrame(() => {
      setImageTransition((transition) => (
        transition?.toIndex === imageTransition.toIndex
          ? { ...transition, isEntering: false }
          : transition
      ));
    });

    return () => cancelAnimationFrame(frame);
  }, [imageTransition]);

  useEffect(() => {
    if (!isDisplayingStillImage || imageLoadState !== 'loading' || imageTransition) return;

    const timeout = setTimeout(() => {
      if (!isAutoplay && imageRetryCount < 1) {
        setImageRetryCount(1);
        setImageLoadState('loading');
        return;
      }
      setImageLoadState('error');
    }, IMAGE_LOAD_TIMEOUT_MS);

    return () => clearTimeout(timeout);
  }, [displayedPhotoId, displayedPhotoSrc, imageLoadState, imageRetryCount, imageTransition, isAutoplay, isDisplayingStillImage]);

  useEffect(() => {
    if (!imageTransition || imageTransition.phase !== 'loading') return;

    const timeout = setTimeout(() => {
      setImageTransition((transition) => {
        if (transition?.toIndex !== imageTransition.toIndex) return transition;
        if (!isAutoplay && transition.retryCount < 1) {
          return { ...transition, isEntering: false, retryCount: transition.retryCount + 1, phase: 'loading' };
        }
        return { ...transition, isEntering: false, phase: 'error' };
      });
    }, IMAGE_LOAD_TIMEOUT_MS);

    return () => clearTimeout(timeout);
  }, [imageTransition, isAutoplay]);

  useEffect(() => {
    if (!imageTransition || imageTransition.phase !== 'animating') return;

    const timeout = setTimeout(() => {
      setDisplayedIndex(imageTransition.toIndex);
      setImageTransition(null);
      setImageLoadState('loaded');
      setImageRetryCount(0);
    }, prefersReducedMotion ? 0 : IMAGE_TRANSITION_DURATION_MS);

    return () => clearTimeout(timeout);
  }, [imageTransition, prefersReducedMotion]);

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
    setIsVideoPlaying(false);
    if (!isAutoplay || photos.length === 0) {
      return;
    }
    handleNext();
  };

  const zoomToPoint = (clientX: number, clientY: number, nextScale: number) => {
    const current = zoomRef.current;
    const viewportCenterX = window.innerWidth / 2;
    const viewportCenterY = window.innerHeight / 2;
    const contentX = (clientX - viewportCenterX - current.x) / current.scale;
    const contentY = (clientY - viewportCenterY - current.y) / current.scale;

    updateZoom({
      scale: nextScale,
      x: clientX - viewportCenterX - contentX * nextScale,
      y: clientY - viewportCenterY - contentY * nextScale,
    });
  };

  const canZoomImage = () => (
    !currentPhoto.isVideo &&
    !currentPhoto.isLivePhoto &&
    !imageTransition &&
    imageLoadState === 'loaded'
  );

  const handleImageDoubleClick = (event: React.MouseEvent<HTMLElement>) => {
    if (isInteractiveTouchTarget(event.target) || !canZoomImage()) return;

    event.preventDefault();
    if (zoomRef.current.scale > MIN_ZOOM) {
      resetZoom();
    } else {
      zoomToPoint(event.clientX, event.clientY, DOUBLE_TAP_ZOOM);
    }
  };

  const handleImageWheel = (event: React.WheelEvent<HTMLElement>) => {
    if (isInteractiveTouchTarget(event.target) || !canZoomImage() || event.deltaY === 0) return;

    event.preventDefault();
    const zoomFactor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    zoomToPoint(
      event.clientX,
      event.clientY,
      clamp(zoomRef.current.scale * zoomFactor, MIN_ZOOM, MAX_ZOOM)
    );
  };

  const handleImagePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (
      event.pointerType !== 'mouse' ||
      event.button !== 0 ||
      isInteractiveTouchTarget(event.target) ||
      currentPhoto.isVideo ||
      currentPhoto.isLivePhoto
    ) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const currentZoom = zoomRef.current;
    mouseGestureRef.current = currentZoom.scale > MIN_ZOOM
      ? {
          type: 'pan',
          startX: event.clientX,
          startY: event.clientY,
          startZoomX: currentZoom.x,
          startZoomY: currentZoom.y,
        }
      : {
          type: 'swipe',
          startX: event.clientX,
          startY: event.clientY,
        };

    if (currentZoom.scale > MIN_ZOOM) {
      setIsGestureActive(true);
    }
  };

  const handleImagePointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;

    const gesture = mouseGestureRef.current;
    if (!gesture) return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    event.preventDefault();

    if (gesture.type === 'pan') {
      updateZoom({
        scale: zoomRef.current.scale,
        x: gesture.startZoomX + deltaX,
        y: gesture.startZoomY + deltaY,
      });
    }
  };

  const handleImagePointerUp = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;

    const gesture = mouseGestureRef.current;
    if (!gesture) return;

    mouseGestureRef.current = null;
    setIsGestureActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (gesture.type === 'pan') return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    const isHorizontalSwipe =
      Math.abs(deltaX) >= SWIPE_TRIGGER_DISTANCE_PX &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.2;

    if (!isHorizontalSwipe) return;

    pauseAutoplayForManualNavigation();
    if (deltaX < 0) {
      handleNext(true);
    } else {
      handlePrevious(true);
    }
  };

  const handleImagePointerCancel = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;

    mouseGestureRef.current = null;
    setIsGestureActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const resetTouchGesture = (resetPinch = true) => {
    gestureRef.current = null;
    setIsGestureActive(false);
    if (resetPinch) {
      didPinchRef.current = false;
    }
    didMoveRef.current = false;
  };

  const handleImageTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (
      isInteractiveTouchTarget(event.target) ||
      currentPhoto.isVideo ||
      currentPhoto.isLivePhoto
    ) return;

    if (event.touches.length === 2) {
      event.preventDefault();
      setIsGestureActive(true);
      didPinchRef.current = true;
      didMoveRef.current = false;
      const midpoint = getTouchMidpoint(event.touches);
      const current = zoomRef.current;
      gestureRef.current = {
        type: 'pinch',
        startDistance: getTouchDistance(event.touches),
        startMidX: midpoint.x,
        startMidY: midpoint.y,
        startScale: current.scale,
        startX: current.x,
        startY: current.y,
      };
      return;
    }

    if (event.touches.length === 1 && zoomRef.current.scale > MIN_ZOOM && imageLoadState === 'loaded') {
      event.preventDefault();
      setIsGestureActive(true);
      didMoveRef.current = false;
      const touch = event.touches[0];
      const current = zoomRef.current;
      gestureRef.current = {
        type: 'pan',
        startTouchX: touch.clientX,
        startTouchY: touch.clientY,
        startX: current.x,
        startY: current.y,
      };
      return;
    }

    if (event.touches.length === 1) {
      const touch = event.touches[0];
      gestureRef.current = {
        type: 'swipe',
        startTouchX: touch.clientX,
        startTouchY: touch.clientY,
      };
      didMoveRef.current = false;
    }
  };

  const handleImageTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    if (isInteractiveTouchTarget(event.target)) return;

    const gesture = gestureRef.current;
    if (!gesture) return;

    if (gesture.type === 'pinch' && event.touches.length === 2) {
      event.preventDefault();
      didMoveRef.current = true;
      const midpoint = getTouchMidpoint(event.touches);
      const nextScale = clamp(
        gesture.startScale * (getTouchDistance(event.touches) / gesture.startDistance),
        MIN_ZOOM,
        MAX_ZOOM
      );
      const viewportCenterX = window.innerWidth / 2;
      const viewportCenterY = window.innerHeight / 2;
      const startContentX = (gesture.startMidX - viewportCenterX - gesture.startX) / gesture.startScale;
      const startContentY = (gesture.startMidY - viewportCenterY - gesture.startY) / gesture.startScale;

      updateZoom({
        scale: nextScale,
        x: midpoint.x - viewportCenterX - startContentX * nextScale,
        y: midpoint.y - viewportCenterY - startContentY * nextScale,
      });
      return;
    }

    if (gesture.type === 'pan' && event.touches.length === 1) {
      event.preventDefault();
      didMoveRef.current = true;
      const touch = event.touches[0];
      updateZoom({
        scale: zoomRef.current.scale,
        x: gesture.startX + touch.clientX - gesture.startTouchX,
        y: gesture.startY + touch.clientY - gesture.startTouchY,
      });
      return;
    }

    if (gesture.type === 'swipe' && event.touches.length === 1) {
      const touch = event.touches[0];
      const deltaX = touch.clientX - gesture.startTouchX;
      const deltaY = touch.clientY - gesture.startTouchY;
      if (Math.hypot(deltaX, deltaY) > TOUCH_MOVE_TOLERANCE_PX) {
        didMoveRef.current = true;
      }
      if (Math.abs(deltaX) > Math.abs(deltaY)) {
        event.preventDefault();
      }
    }
  };

  const handleImageTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const isInteractiveTarget = isInteractiveTouchTarget(event.target);
    const didMove = didMoveRef.current;
    const didPinch = didPinchRef.current;
    const gesture = gestureRef.current;
    resetTouchGesture(!didPinch || event.touches.length === 0);

    if (isInteractiveTarget || currentPhoto.isVideo || currentPhoto.isLivePhoto) {
      lastTapRef.current = null;
      return;
    }

    if (didPinch) return;

    if (gesture?.type === 'swipe') {
      if (event.changedTouches.length !== 1 || event.touches.length > 0) return;

      const touch = event.changedTouches[0];
      const deltaX = touch.clientX - gesture.startTouchX;
      const deltaY = touch.clientY - gesture.startTouchY;
      const isHorizontalSwipe =
        Math.abs(deltaX) >= SWIPE_TRIGGER_DISTANCE_PX &&
        Math.abs(deltaX) > Math.abs(deltaY) * 1.2;

      if (isHorizontalSwipe) {
        pauseAutoplayForManualNavigation();
        if (deltaX < 0) {
          handleNext(true);
        } else {
          handlePrevious(true);
        }
        return;
      }

      if (didMove) return;
    }

    if (imageLoadState !== 'loaded') {
      lastTapRef.current = null;
      return;
    }

    if (didMove) return;

    if (event.changedTouches.length !== 1 || event.touches.length > 0) return;

    const touch = event.changedTouches[0];
    const now = Date.now();
    const lastTap = lastTapRef.current;
    lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };

    if (
      lastTap &&
      now - lastTap.time < DOUBLE_TAP_DELAY_MS &&
      Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 40
    ) {
      event.preventDefault();
      lastTapRef.current = null;
      if (zoomRef.current.scale > MIN_ZOOM) {
        resetZoom();
      } else {
        zoomToPoint(touch.clientX, touch.clientY, DOUBLE_TAP_ZOOM);
      }
    }
  };

  if (!currentPhoto) {
    return null;
  }

  const handleAutoplayClick = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const newAutoplay = !isAutoplay;
    setIsAutoplay(newAutoplay);
    onAutoplayToggle?.(newAutoplay);
  };

  const transitionFromPhoto = imageTransition ? photos[imageTransition.fromIndex] : null;
  const transitionToPhoto = imageTransition ? photos[imageTransition.toIndex] : null;
  const transitionOffset = imageTransition?.direction === 'next' ? '100%' : '-100%';
  const outgoingOffset = imageTransition?.direction === 'next' ? '-100%' : '100%';
  const isLeavingTransition = imageTransition ? !imageTransition.isEntering : false;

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
        className="absolute inset-0 flex items-center justify-center w-full h-full overflow-hidden select-none"
        onPointerDown={handleImagePointerDown}
        onPointerMove={handleImagePointerMove}
        onPointerUp={handleImagePointerUp}
        onPointerCancel={handleImagePointerCancel}
        onTouchStart={handleImageTouchStart}
        onTouchMove={handleImageTouchMove}
        onTouchEnd={handleImageTouchEnd}
        onTouchCancel={() => resetTouchGesture()}
        onDoubleClick={handleImageDoubleClick}
        onWheel={handleImageWheel}
        style={{
          touchAction: displayedPhoto?.isVideo || displayedPhoto?.isLivePhoto ? 'auto' : 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        {displayedPhoto && (displayedPhoto.isVideo ? displayedPhoto.videoSrc : displayedPhoto.isLivePhoto ? displayedPhoto.livePhotoVideoSrc : undefined) ? (
          <>
            <video
              key={displayedPhoto.id}
              ref={videoRef}
              src={displayedPhoto.isVideo ? displayedPhoto.videoSrc : displayedPhoto.livePhotoVideoSrc}
              poster={displayedPhoto.isLivePhoto ? displayedPhoto.src : undefined}
              controls
              autoPlay
              muted
              playsInline
              loop={!!displayedPhoto.isLivePhoto}
              className="object-contain"
              style={{
                width: '100vw',
                height: '100vh',
                objectFit: 'contain',
              }}
              onLoadStart={() => setIsVideoLoading(true)}
              onWaiting={() => setIsVideoLoading(true)}
              onStalled={() => setIsVideoLoading(true)}
              onLoadedMetadata={() => {
                setIsVideoLoading(false);
                if (displayedPhoto.isLivePhoto) setImageLoadState('loaded');
              }}
              onCanPlay={(event) => {
                setIsVideoLoading(false);
                playVideo(event.currentTarget);
              }}
              onPlaying={() => {
                setIsVideoLoading(false);
                setIsVideoPlaying(true);
              }}
              onPause={() => setIsVideoPlaying(false)}
              onEnded={displayedPhoto.isLivePhoto ? undefined : handleVideoEnded}
              onError={() => {
                setIsVideoLoading(false);
                if (displayedPhoto.isLivePhoto) setImageLoadState('error');
              }}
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
        ) : imageTransition && transitionFromPhoto && transitionToPhoto ? (
          <>
            {imageTransition.fromFailure ? (
              <div
                className="absolute flex h-full w-full items-center justify-center bg-black transition-transform duration-300 ease-out motion-reduce:transition-none"
                style={{
                  transform: isLeavingTransition ? `translate3d(${outgoingOffset}, 0, 0)` : 'translate3d(0, 0, 0)',
                  transition: prefersReducedMotion
                    ? 'none'
                    : `transform ${IMAGE_TRANSITION_DURATION_MS}ms ${IMAGE_TRANSITION_EASING}`,
                }}
                aria-label="Previous image failed to load"
              >
                <ImageOff className="h-10 w-10 text-white/90 drop-shadow-lg sm:h-12 sm:w-12" />
              </div>
            ) : (
              <img
                src={transitionFromPhoto.src || '/placeholder.svg'}
                alt={transitionFromPhoto.name}
                className={`absolute object-contain transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  isLeavingTransition ? 'pointer-events-none' : ''
                }`}
                style={{
                  width: '100vw',
                  height: '100vh',
                  objectFit: 'contain',
                  transform: isLeavingTransition
                    ? `translate3d(${outgoingOffset}, 0, 0)`
                    : `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
                  transformOrigin: 'center center',
                  transition: isGestureActive
                    ? 'none'
                    : prefersReducedMotion
                      ? 'none'
                      : isLeavingTransition
                        ? `transform ${IMAGE_TRANSITION_DURATION_MS}ms ${IMAGE_TRANSITION_EASING}`
                        : 'transform 180ms ease-out',
                  cursor: zoom.scale > MIN_ZOOM ? 'grab' : 'zoom-in',
                }}
                draggable={false}
              />
            )}
            <img
              key={`${transitionToPhoto.id}-incoming-${imageTransition.retryCount}`}
              src={transitionToPhoto.src || '/placeholder.svg'}
              alt={transitionToPhoto.name}
              className="absolute object-contain transition-transform duration-300 ease-out motion-reduce:transition-none pointer-events-none"
              style={{
                width: '100vw',
                height: '100vh',
                objectFit: 'contain',
                transform: imageTransition.isEntering
                  ? `translate3d(${transitionOffset}, 0, 0)`
                  : 'translate3d(0, 0, 0)',
                opacity: imageTransition.phase === 'animating' ? 1 : 0,
                transition: prefersReducedMotion
                  ? 'none'
                  : `transform ${IMAGE_TRANSITION_DURATION_MS}ms ${IMAGE_TRANSITION_EASING}, opacity 200ms ease-out`,
              }}
              draggable={false}
              onLoad={() => {
                setImageTransition((transition) => (
                  transition?.toIndex === imageTransition.toIndex
                    ? { ...transition, isEntering: false, phase: 'animating' }
                    : transition
                ));
              }}
              onError={() => {
                setImageTransition((transition) => {
                  if (transition?.toIndex !== imageTransition.toIndex) return transition;
                  if (!isAutoplay && transition.retryCount < 1) {
                    return { ...transition, isEntering: false, retryCount: transition.retryCount + 1, phase: 'loading' };
                  }
                  return { ...transition, isEntering: false, phase: 'error' };
                });
              }}
            />
            <div
              className="absolute inset-0 z-30 flex items-center justify-center bg-black text-white/90 pointer-events-none transition-transform motion-reduce:transition-none"
              style={{
                transform: imageTransition.isEntering
                  ? `translate3d(${transitionOffset}, 0, 0)`
                  : 'translate3d(0, 0, 0)',
                opacity: imageTransition.phase === 'loading' ? 1 : 0,
                transition: prefersReducedMotion
                  ? 'none'
                  : `transform ${IMAGE_TRANSITION_DURATION_MS}ms ${IMAGE_TRANSITION_EASING}, opacity 200ms ease-out`,
              }}
              aria-live="polite"
              aria-hidden={imageTransition.phase !== 'loading'}
              aria-label="Loading next image"
            >
              <Loader2 className="h-7 w-7 animate-spin drop-shadow-lg sm:h-8 sm:w-8" />
            </div>
            <div
              className="absolute inset-0 z-30 flex items-center justify-center bg-black text-white/90 pointer-events-none transition-transform motion-reduce:transition-none"
              style={{
                transform: imageTransition.isEntering
                  ? `translate3d(${transitionOffset}, 0, 0)`
                  : 'translate3d(0, 0, 0)',
                opacity: imageTransition.phase === 'error' ? 1 : 0,
                transition: prefersReducedMotion
                  ? 'none'
                  : `transform ${IMAGE_TRANSITION_DURATION_MS}ms ${IMAGE_TRANSITION_EASING}, opacity 200ms ease-out`,
              }}
              aria-hidden={imageTransition.phase !== 'error'}
              aria-label="Next image failed to load"
            >
              <ImageOff className="h-10 w-10 drop-shadow-lg sm:h-12 sm:w-12" />
            </div>
          </>
        ) : displayedPhoto ? (
          <>
            <img
              key={`${displayedPhoto.id}-${imageRetryCount}`}
              src={displayedPhoto.src || '/placeholder.svg'}
              alt={displayedPhoto.name}
              className={`object-contain ${isCurrentPhotoLoaded ? 'opacity-100' : 'opacity-0'}`}
              style={{
                width: '100vw',
                height: '100vh',
                objectFit: 'contain',
                transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
                transformOrigin: 'center center',
                transition: isGestureActive || prefersReducedMotion
                  ? 'none'
                  : 'transform 180ms ease-out, opacity 300ms ease',
                cursor: zoom.scale > MIN_ZOOM ? 'grab' : 'zoom-in',
              }}
              draggable={false}
              onLoad={() => setImageLoadState('loaded')}
              onError={() => {
                if (!isAutoplay && imageRetryCount < 1) {
                  setImageRetryCount(1);
                  setImageLoadState('loading');
                  return;
                }
                setImageLoadState('error');
              }}
            />
            {!isCurrentPhotoLoaded && !isCurrentPhotoFailed && (
              <div
                className="absolute inset-0 z-30 flex items-center justify-center p-4 text-white/90 pointer-events-none"
                aria-live="polite"
                aria-label="Loading image"
              >
                <Loader2 className="h-6 w-6 animate-spin drop-shadow-lg sm:h-8 sm:w-8" />
              </div>
            )}
            {isCurrentPhotoFailed && (
              <div
                className="absolute inset-0 z-30 flex items-center justify-center text-white/90"
                aria-label="Image failed to load"
              >
                <ImageOff className="h-10 w-10 drop-shadow-lg sm:h-12 sm:w-12" />
              </div>
            )}
          </>
        ) : null}
      </div>

      {currentPhoto.isVideo ? (
        <>
          <div className="absolute top-4 left-4 z-40 flex items-center gap-2">
            <p className="rounded-md bg-black/70 px-3 py-2 text-xs text-white shadow-lg sm:text-sm">
              {currentIndex + 1} / {photos.length}
            </p>
            <Button
              size="icon"
              variant="outline"
              onClick={handleAutoplayClick}
              className="border-white/40 bg-black/70 text-white shadow-lg hover:bg-black/90 hover:text-white"
              aria-label={isAutoplay ? 'Pause slideshow' : 'Start slideshow'}
              title={isAutoplay ? 'Pause slideshow' : 'Start slideshow'}
            >
              {isAutoplay ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
            </Button>
          </div>

          {!isVideoPlaying && (
            <>
              <Button
                size="icon"
                variant="outline"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handlePrevious();
                }}
                className="absolute left-4 top-1/2 z-40 h-11 w-11 -translate-y-1/2 border-white/40 bg-black/70 text-white shadow-lg hover:bg-black/90 hover:text-white"
                aria-label="Previous media"
              >
                <ChevronLeft className="w-5 h-5" />
              </Button>

              <Button
                size="icon"
                variant="outline"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleNext();
                }}
                className="absolute right-4 top-1/2 z-40 h-11 w-11 -translate-y-1/2 border-white/40 bg-black/70 text-white shadow-lg hover:bg-black/90 hover:text-white"
                aria-label="Next media"
              >
                <ChevronRight className="w-5 h-5" />
              </Button>
            </>
          )}
        </>
      ) : (
        <div className="absolute bottom-0 left-0 right-0 z-40 flex w-full flex-col items-center gap-4 bg-gradient-to-t from-black/80 via-black/60 to-transparent pb-6 pt-12">
          <p className="text-xs text-white/60 sm:text-sm">
            {currentIndex + 1} / {photos.length}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <Button
              size="icon"
              variant="outline"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handlePrevious();
              }}
              className="bg-white/10 border-white/20 text-white hover:bg-white/20"
              aria-label="Previous media"
            >
              <ChevronLeft className="w-5 h-5" />
            </Button>

            <Button
              variant="outline"
              onClick={handleAutoplayClick}
              className="bg-white/10 border-white/20 text-white hover:bg-white/20"
              aria-label={isAutoplay ? 'Pause slideshow' : 'Start slideshow'}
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
              aria-label="Next media"
            >
              <ChevronRight className="w-5 h-5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
