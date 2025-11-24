import { useMemo } from 'react';
import { createDatabaseClient } from '@/lib/database/client';

export function useDatabase() {
  return useMemo(() => createDatabaseClient(), []);
}




