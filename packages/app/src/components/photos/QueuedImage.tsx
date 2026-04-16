'use client';

import { useRef, useState, useEffect } from 'react';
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
  const placeholderRef = useRef<HTMLDivElement>(null);
  const [activeSrc, setActiveSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const idRef = useRef(`qi-${++idCounter}`);
  const enqueuedRef = useRef(false);

  useEffect(() => {
    if (enqueuedRef.current) return;

    const el = placeholderRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          enqueuedRef.current = true;
          observer.disconnect();
          imageQueue.enqueue(idRef.current, priority).then(() => {
            setActiveSrc(src);
          });
        }
      },
      { rootMargin }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [src, priority, rootMargin]);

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
