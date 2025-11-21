import { createClient } from '@supabase/supabase-js';

export function createDatabaseClient() {
  return createClient(
    process.env.NEXT_PUBLIC_DATABASE_URL!,
    process.env.NEXT_PUBLIC_DATABASE_ANON_KEY!
  );
}

