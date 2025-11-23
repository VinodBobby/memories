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
 * Log a visit once per session (using sessionStorage)
 * This ensures only one visit is logged per browser session
 */
export async function logSessionVisit(): Promise<void> {
  if (typeof window === 'undefined') return;
  
  try {
    // Check if visit has already been logged in this session
    const visitLogged = sessionStorage.getItem('visit_logged');
    if (visitLogged === 'true') {
      return; // Already logged in this session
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
    
    // Mark as logged in this session
    sessionStorage.setItem('visit_logged', 'true');
  } catch {
    // Silently fail analytics
  }
}

