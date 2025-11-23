import { createServerClient as createAuthServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

const databaseSchema =
  process.env.NEXT_PUBLIC_DATABASE_SCHEMA || 'api';

const supabaseDbOptions = {
  db: {
    schema: databaseSchema,
  },
  global: {
    headers: {
      'Content-Profile': databaseSchema,
      'Accept-Profile': databaseSchema,
    },
  },
} as const;

export async function createAuthServer() {
  const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
  const databaseAnonKey = process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;

  if (!databaseUrl || !databaseAnonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_DATABASE_URL or NEXT_PUBLIC_DATABASE_ANON_KEY environment variables'
    );
  }

  const cookieStore = await cookies();

  const client = createAuthServerClient(databaseUrl, databaseAnonKey, {
    ...supabaseDbOptions,
    cookies: {
      get(name: string) {
        return cookieStore.get(name)?.value;
      },
      set(name, value, options) {
        try {
          cookieStore.set({
            name,
            value,
            ...options,
            sameSite: 'lax',
            path: '/',
          });
        } catch {
          // The `set` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing
          // user sessions.
        }
      },
      remove(name, options) {
        cookieStore.delete({
          name,
          ...options,
          path: '/',
        });
      },
    },
  });

  // Try getUser() instead of getSession() - it's more reliable
  try {
    await client.auth.getUser();
  } catch {
    // Ignore errors - user might not be authenticated
  }

  return client;
}

