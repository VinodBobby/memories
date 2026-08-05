import { getLocalStorageWithExpiry, setLocalStorageWithExpiry } from '@/lib/utils';

const ROLE_CACHE_KEY = 'user_role';
const ROLE_FETCHED_KEY = 'user_role_fetched';
const ROLE_CACHE_HOURS = 24;

let roleRequest: Promise<string | null> | null = null;

export function getUserRole(): Promise<string | null> {
  const cachedRole = getLocalStorageWithExpiry(ROLE_CACHE_KEY);
  if (cachedRole) {
    return Promise.resolve(cachedRole);
  }

  if (getLocalStorageWithExpiry(ROLE_FETCHED_KEY) === 'true') {
    return Promise.resolve(null);
  }

  if (roleRequest) {
    return roleRequest;
  }

  roleRequest = fetch('/api/users/roles', { cache: 'default' })
    .then((response) => {
      if (!response.ok) {
        throw new Error('Failed to fetch user role');
      }
      return response.json() as Promise<{ role?: string }>;
    })
    .then((data) => {
      const role = data.role || null;
      if (role) {
        setLocalStorageWithExpiry(ROLE_CACHE_KEY, role, ROLE_CACHE_HOURS);
      }
      setLocalStorageWithExpiry(ROLE_FETCHED_KEY, 'true', ROLE_CACHE_HOURS);
      return role;
    })
    .catch(() => {
      setLocalStorageWithExpiry(ROLE_FETCHED_KEY, 'true', ROLE_CACHE_HOURS);
      return null;
    })
    .finally(() => {
      roleRequest = null;
    });

  return roleRequest;
}

export function clearUserRoleCache(): void {
  roleRequest = null;

  if (typeof window === 'undefined') return;

  try {
    localStorage.removeItem(ROLE_CACHE_KEY);
    localStorage.removeItem(ROLE_FETCHED_KEY);
  } catch {
    // Silently fail if localStorage is unavailable.
  }
}
