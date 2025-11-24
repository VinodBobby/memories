import { useMemo } from 'react';
import { createAuthClient } from '@/lib/auth/client';

export function useAuth() {
  return useMemo(() => createAuthClient(), []);
}




