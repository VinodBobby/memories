import { createBrowserClient } from '@supabase/ssr';

export function createAuthClient() {
  const url = process.env.NEXT_PUBLIC_DATABASE_URL;
  const key = process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;

  if (!url || !key) {
    console.error('Missing Supabase environment variables:', {
      hasUrl: !!url,
      hasKey: !!key,
    });
    throw new Error(
      'Missing NEXT_PUBLIC_DATABASE_URL or NEXT_PUBLIC_DATABASE_ANON_KEY. Please check your .env.local file.'
    );
  }

  // createBrowserClient from @supabase/ssr automatically handles cookies
  return createBrowserClient(url, key);
}

