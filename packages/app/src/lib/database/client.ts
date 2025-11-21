import { createAuthClient } from '@/lib/auth/client';

export function createDatabaseClient() {
  if (typeof window === 'undefined') {
    throw new Error(
      'createDatabaseClient is client-only. Use createAuthServer() on the server.'
    );
  }
  return createAuthClient();
}

