'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import LogoutButton from '@/components/auth/LogoutButton';
import { getLocalStorageWithExpiry, setLocalStorageWithExpiry } from '@/lib/utils';

export default function Navigation() {
  const pathname = usePathname();
  const [userRole, setUserRole] = useState<string | null>(() => {
    // Initialize from localStorage if available (prevents re-fetch on remount)
    // Cache expires after 24 hours
    return getLocalStorageWithExpiry('user_role');
  });
  const [hasFetched, setHasFetched] = useState(() => {
    // Check if we've already fetched in the last 24 hours
    const cached = getLocalStorageWithExpiry('user_role_fetched');
    return cached === 'true';
  });

  useEffect(() => {
    // Only fetch once per 24 hours - cache in component state and localStorage
    if (hasFetched) return;
    
    // Fetch user role with cache headers
    fetch('/api/users/roles', {
      cache: 'default',
    })
      .then((res) => {
        if (res.ok) {
          return res.json();
        }
        throw new Error('Not authenticated');
      })
      .then((data) => {
        if (data.role) {
          setUserRole(data.role);
          // Persist in localStorage for 24 hours to prevent re-fetch
          setLocalStorageWithExpiry('user_role', data.role, 24);
        }
        setHasFetched(true);
        setLocalStorageWithExpiry('user_role_fetched', 'true', 24);
      })
      .catch(() => {
        // Silently fail if not authenticated
        setHasFetched(true);
        setLocalStorageWithExpiry('user_role_fetched', 'true', 24);
      });
  }, [hasFetched]);

  const isActive = (path: string) => pathname === path;

  return (
    <nav className="sticky top-0 z-50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 shadow-sm border-b border-border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex">
            <div className="flex-shrink-0 flex items-center">
              <Link href="/galleries" className="text-xl font-bold bg-gradient-to-r from-blue-600 to-teal-500 bg-clip-text text-transparent">
                Memories
              </Link>
            </div>
            <div className="hidden sm:ml-6 sm:flex sm:space-x-8">
              <Link
                href="/galleries"
                className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors ${
                  isActive('/galleries')
                    ? 'border-blue-500 text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                }`}
              >
                My Galleries
              </Link>
              <Link
                href="/galleries/new"
                className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors ${
                  isActive('/galleries/new')
                    ? 'border-blue-500 text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                }`}
              >
                New Gallery
              </Link>
              {userRole === 'admin' && (
                <Link
                  href="/admin/users"
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors ${
                    isActive('/admin/users')
                      ? 'border-blue-500 text-foreground'
                      : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                  }`}
                >
                  Admin
                </Link>
              )}
            </div>
          </div>
          <div className="flex items-center">
            <LogoutButton />
          </div>
        </div>
      </div>
    </nav>
  );
}


