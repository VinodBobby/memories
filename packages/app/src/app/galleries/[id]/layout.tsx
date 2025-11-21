'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { generateDeviceId, logVisit } from '@/lib/utils';

export default function GalleryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname.includes('/galleries/')) return;
    
    const galleryId = pathname.split('/galleries/')[1]?.split('/')[0];
    if (!galleryId) return;

    const deviceId = generateDeviceId();
    if (deviceId) {
      logVisit({
        gallery_id: galleryId,
        device_id: deviceId,
        user_agent: navigator.userAgent,
        referrer: document.referrer || undefined,
      });
    }
  }, [pathname]);

  return <>{children}</>;
}

