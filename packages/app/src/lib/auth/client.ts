import { createBrowserClient } from '@supabase/ssr';

type BrowserClient = ReturnType<typeof createBrowserClient>;

let browserClient: BrowserClient | null = null;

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

function getCookie(name: string) {
  if (typeof document === 'undefined') return undefined;
  const value = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.split('=')[1]) : undefined;
}

function setCookie(
  name: string,
  value: string,
  options?: {
    path?: string;
    maxAge?: number;
    expires?: Date;
    domain?: string;
    sameSite?: boolean | 'lax' | 'strict' | 'none';
    secure?: boolean;
  }
) {
  if (typeof document === 'undefined') return;
  let cookieString = `${name}=${encodeURIComponent(value)}`;
  cookieString += `; path=${options?.path ?? '/'}`;
  
  const sameSite = options?.sameSite;
  if (sameSite !== undefined && sameSite !== false) {
    const sameSiteValue = typeof sameSite === 'boolean' ? 'lax' : sameSite;
    cookieString += `; SameSite=${sameSiteValue}`;
  } else if (sameSite === undefined) {
    cookieString += `; SameSite=lax`;
  }
  
  if (options?.maxAge !== undefined) {
    cookieString += `; Max-Age=${options.maxAge}`;
  }
  if (options?.expires) {
    cookieString += `; Expires=${options.expires.toUTCString()}`;
  }
  if (options?.domain) {
    cookieString += `; Domain=${options.domain}`;
  }
  if (options?.secure ?? window.location.protocol === 'https:') {
    cookieString += '; Secure';
  }
  document.cookie = cookieString;
}

function removeCookie(
  name: string,
  options?: {
    path?: string;
    domain?: string;
  }
) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; Max-Age=0; path=${options?.path ?? '/'}${
    options?.domain ? `; Domain=${options.domain}` : ''
  }; SameSite=Lax`;
}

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

  if (browserClient) {
    return browserClient;
  }

  const client = createBrowserClient(url, key, {
    ...supabaseDbOptions,
    cookies: {
      get: getCookie,
      set: setCookie,
      remove: removeCookie,
    },
  });

  browserClient = client;
  return client;
}
