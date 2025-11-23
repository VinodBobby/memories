export function generateDeviceId(): string {
  if (typeof window === 'undefined') {
    return '';
  }

  try {
    let deviceId = localStorage.getItem('device_id');
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      localStorage.setItem('device_id', deviceId);
    }
    return deviceId;
  } catch {
    return '';
  }
}

/**
 * localStorage utility with expiration support
 */
export function setLocalStorageWithExpiry(key: string, value: string, expiryHours: number): void {
  if (typeof window === 'undefined') return;
  
  try {
    const now = new Date();
    const item = {
      value,
      expiry: now.getTime() + expiryHours * 60 * 60 * 1000, // Convert hours to milliseconds
    };
    localStorage.setItem(key, JSON.stringify(item));
  } catch {
    // Silently fail if localStorage is unavailable
  }
}

/**
 * Get value from localStorage with expiration check
 * Returns null if expired or not found
 */
export function getLocalStorageWithExpiry(key: string): string | null {
  if (typeof window === 'undefined') return null;
  
  try {
    const itemStr = localStorage.getItem(key);
    if (!itemStr) {
      return null;
    }
    
    const item = JSON.parse(itemStr);
    const now = new Date();
    
    // Check if expired
    if (now.getTime() > item.expiry) {
      localStorage.removeItem(key);
      return null;
    }
    
    return item.value;
  } catch {
    return null;
  }
}

/**
 * Log a visit once per 24 hours (using localStorage with expiration)
 * This ensures only one visit is logged per day per device
 */
export async function logSessionVisit(): Promise<void> {
  if (typeof window === 'undefined') return;
  
  try {
    // Check if visit has already been logged in the last 24 hours
    const visitLogged = getLocalStorageWithExpiry('visit_logged');
    if (visitLogged === 'true') {
      return; // Already logged in the last 24 hours
    }
    
    const deviceId = generateDeviceId();
    if (!deviceId) {
      return; // Can't log without device ID
    }
    
    // Log the visit
    await fetch('/api/visits', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        device_id: deviceId,
        user_agent: navigator.userAgent,
        referrer: document.referrer || undefined,
      }),
      keepalive: true,
    });
    
    // Mark as logged for 24 hours
    setLocalStorageWithExpiry('visit_logged', 'true', 24);
  } catch {
    // Silently fail analytics
  }
}

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
