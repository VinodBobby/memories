'use client';

import { useEffect } from 'react';
import { logSessionVisit } from '@/lib/utils';

/**
 * Component that logs a visit once per 24 hours
 * Mounted in the root layout to track daily visits
 */
export default function SessionVisitLogger() {
  useEffect(() => {
    // Log visit once when component mounts (once per 24 hours)
    logSessionVisit().catch(() => {
      // Silently fail analytics
    });
  }, []); // Empty dependency array - only run once on mount

  return null; // This component doesn't render anything
}

