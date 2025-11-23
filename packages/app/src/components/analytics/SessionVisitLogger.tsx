'use client';

import { useEffect } from 'react';
import { logSessionVisit } from '@/lib/utils';

/**
 * Component that logs a visit once per session
 * Mounted in the root layout to track initial session load
 */
export default function SessionVisitLogger() {
  useEffect(() => {
    // Log visit once when component mounts (once per session)
    logSessionVisit().catch(() => {
      // Silently fail analytics
    });
  }, []); // Empty dependency array - only run once on mount

  return null; // This component doesn't render anything
}

