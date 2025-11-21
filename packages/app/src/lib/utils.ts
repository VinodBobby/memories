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

export async function logVisit(data: {
  gallery_id?: string;
  photo_id?: string;
  device_id: string;
  ip_address?: string;
  user_agent?: string;
  referrer?: string;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  
  try {
    await fetch('/api/visits', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
      keepalive: true,
    });
  } catch {
    // Silently fail analytics
  }
}

