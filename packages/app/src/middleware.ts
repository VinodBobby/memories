import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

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
};

export async function middleware(request: NextRequest) {
  // Check if environment variables are available
  const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
  const databaseAnonKey = process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;

  // If env vars are missing, just pass through
  if (!databaseUrl || !databaseAnonKey) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request,
  });

  try {
    // Log cookies for debugging (only in development)
    if (process.env.NODE_ENV === 'development') {
      const supabaseCookies = request.cookies.getAll().filter(c => c.name.startsWith('sb-'));
      if (supabaseCookies.length > 0) {
        console.log('[Middleware] Found Supabase cookies:', supabaseCookies.map(c => c.name));
        // Log cookie values (truncated) to see if they have content
        supabaseCookies.forEach(cookie => {
          console.log(`[Middleware] Cookie ${cookie.name}: ${cookie.value.substring(0, 50)}... (length: ${cookie.value.length})`);
        });
      }
    }

    const authClient = createServerClient(databaseUrl, databaseAnonKey, {
      ...supabaseDbOptions,
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name, value, options) {
          request.cookies.set({
            name,
            value,
            ...options,
            sameSite: 'lax',
            path: '/',
          });
          response.cookies.set(name, value, {
            ...options,
            sameSite: 'lax',
            path: '/',
          });
        },
        remove(name, options) {
          request.cookies.delete({
            name,
            ...options,
            path: '/',
          });
          response.cookies.delete({
            name,
            ...options,
            path: '/',
          });
        },
      },
    });

    // Try getUser() first - it handles session reconstruction better
    const { data: { user }, error: userError } = await authClient.auth.getUser();
    
    if (process.env.NODE_ENV === 'development') {
      if (user) {
        console.log('[Middleware] User found:', user.id);
        // Get session after user is found
        const { data: { session } } = await authClient.auth.getSession();
        if (session) {
          console.log('[Middleware] Session validated');
        }
      } else {
        console.log('[Middleware] No user found. Error:', userError?.message);
        // Try getSession as fallback
        const { data: { session }, error: sessionError } = await authClient.auth.getSession();
        if (session) {
          console.log('[Middleware] Session found but no user:', sessionError?.message);
        } else {
          console.log('[Middleware] No session either. Session error:', sessionError?.message);
        }
      }
    }
  } catch (error) {
    // If auth fails, just pass through
    // This is an optimistic check - actual auth is validated in route handlers
    if (process.env.NODE_ENV === 'development') {
      console.error('[Middleware] Auth error:', error);
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - api/auth/callback (auth callback handler)
     */
    '/((?!_next/static|_next/image|favicon.ico|api/auth/callback).*)',
  ],
};

