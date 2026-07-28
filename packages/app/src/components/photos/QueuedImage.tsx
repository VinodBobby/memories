'use client';

import { useRef, useState, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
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

  return (
    <div
      ref={placeholderRef}
      className="relative overflow-hidden bg-muted"
      style={style}
      role="img"
      aria-label={alt}
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={alt}
          className={`${className || ''} transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          onLoad={handleLoad}
          onError={handleError}
          decoding="async"
          {...rest}
        />
      ) : (
        <div className="absolute inset-0 animate-pulse" />
      )}
      {!loaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none text-muted-foreground/70">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      )}
    </div>
  );
}
