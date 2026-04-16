'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import { imageQueue } from '@/lib/image-queue';

interface QueuedImageProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  priority?: number;
  rootMargin?: string;
  onLoad?: () => void;
  onError?: () => void;
}

let idCounter = 0;

export default function QueuedImage({
  src,
  alt,
  className,
  style,
  priority = 0,
  rootMargin = '200px 0px',
  onLoad,
  onError,
}: QueuedImageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeSrc, setActiveSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const idRef = useRef(`qi-${++idCounter}`);

  const handleVisible = useCallback(() => {
    const id = idRef.current;
    imageQueue.enqueue(id, priority).then(() => {
      setActiveSrc(src);
    });
  }, [src, priority]);

  useEffect(() => {
    const el = containerRef.current;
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
  }, [handleVisible, rootMargin]);

  useEffect(() => {
    return () => {
      imageQueue.cancel(idRef.current);
    };
  }, []);

  const handleLoad = () => {
    setLoaded(true);
    imageQueue.release(idRef.current);
    onLoad?.();
  };

  const handleError = () => {
    setLoaded(true);
    imageQueue.release(idRef.current);
    onError?.();
  };

  return (
    <div ref={containerRef} className={className} style={style}>
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={alt}
          className={`w-full h-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          onLoad={handleLoad}
          onError={handleError}
          decoding="async"
        />
      ) : (
        <div className="w-full h-full bg-muted animate-pulse" />
      )}
    </div>
  );
}
