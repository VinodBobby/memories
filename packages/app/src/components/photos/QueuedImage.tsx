'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import { imageQueue } from '@/lib/image-queue';

interface QueuedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  priority?: number;
  rootMargin?: string;
}

let idCounter = 0;

export default function QueuedImage({
  src,
  alt,
  priority = 0,
  rootMargin = '200px 0px',
  className,
  style,
  onLoad,
  onError,
  ...rest
}: QueuedImageProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const placeholderRef = useRef<HTMLDivElement>(null);
  const [activeSrc, setActiveSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const idRef = useRef(`qi-${++idCounter}`);

  const handleVisible = useCallback(() => {
    imageQueue.enqueue(idRef.current, priority).then(() => {
      setActiveSrc(src);
    });
  }, [src, priority]);

  useEffect(() => {
    const el = activeSrc ? imgRef.current : placeholderRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          handleVisible();
        }
      },
      { rootMargin }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      imageQueue.cancel(idRef.current);
    };
  }, [handleVisible, rootMargin, activeSrc]);

  useEffect(() => {
    return () => {
      imageQueue.cancel(idRef.current);
    };
  }, []);

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setLoaded(true);
    imageQueue.release(idRef.current);
    onLoad?.(e);
  };

  const handleError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setLoaded(true);
    imageQueue.release(idRef.current);
    onError?.(e);
  };

  if (activeSrc) {
    return (
      <img
        ref={imgRef}
        src={activeSrc}
        alt={alt}
        className={`${className || ''} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        style={style}
        onLoad={handleLoad}
        onError={handleError}
        decoding="async"
        {...rest}
      />
    );
  }

  return (
    <div
      ref={placeholderRef}
      className={`bg-muted animate-pulse ${className || ''}`}
      style={style}
      role="img"
      aria-label={alt}
    />
  );
}
