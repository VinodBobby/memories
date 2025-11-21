'use client';

import Image from 'next/image';
import { useEffect, useMemo } from 'react';
import type { Photo } from '@memories/shared';
import { generateDeviceId, logVisit } from '@/lib/utils';

interface PhotoGridProps {
  photos: Photo[];
  galleryId?: string;
}

export default function PhotoGrid({ photos, galleryId }: PhotoGridProps) {
  useEffect(() => {
    if (!galleryId) return;
    
    const deviceId = generateDeviceId();
    if (deviceId) {
      logVisit({
        gallery_id: galleryId,
        device_id: deviceId,
        user_agent: navigator.userAgent,
        referrer: document.referrer || undefined,
      }).catch(() => {
        // Silently fail analytics
      });
    }
  }, [galleryId]);

  const imageServiceUrl = useMemo(
    () => process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
    []
  );

  const cdnUrl = useMemo(
    () => process.env.NEXT_PUBLIC_CDN_URL,
    []
  );

  if (photos.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">No photos in this gallery yet.</p>
      </div>
    );
  }

  const getImageUrl = (photo: Photo) => {
    if (cdnUrl && photo.webp_path) {
      return `${cdnUrl}/processed/${photo.webp_path}`;
    }
    if (photo.webp_path) {
      return `${imageServiceUrl}/processed/${photo.webp_path}`;
    }
    return `${imageServiceUrl}/processed/${photo.storage_path}`;
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      {photos.map((photo) => (
        <div
          key={photo.id}
          className="relative aspect-square bg-gray-200 rounded-lg overflow-hidden group cursor-pointer"
        >
          <Image
            src={getImageUrl(photo)}
            alt={photo.original_filename}
            fill
            unoptimized={process.env.NODE_ENV !== 'production'}
            className="object-cover group-hover:scale-105 transition-transform"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            loading="lazy"
            placeholder="blur"
            blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAoDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAhEAACAQMDBQAAAAAAAAAAAAABAgMABAUGIWGRkqGx0f/EABUBAQEAAAAAAAAAAAAAAAAAAAMF/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAECEgMRkf/aAAwDAQACEQMRAD8AltJagyeH0AthI5xdrLcNM91BF5pX2HaH9bcfaSXWGaRmknyJckliyjqTzSlT54b6bk+h0R//2Q=="
          />
        </div>
      ))}
    </div>
  );
}
