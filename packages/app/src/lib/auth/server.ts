import { createServerClient as createAuthServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createAuthServer() {
  const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
  const databaseAnonKey = process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;

  if (!databaseUrl || !databaseAnonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_DATABASE_URL or NEXT_PUBLIC_DATABASE_ANON_KEY environment variables'
    );
  }

  const cookieStore = await cookies();

  return createAuthServerClient(databaseUrl, databaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: any }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be ignored if you have proxy refreshing
          // user sessions.
        }
      },
    },
  });
}

