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
} as const;

export async function middleware(request: NextRequest) {
  // Skip middleware for API routes - they handle their own auth
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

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

    // Only call getUser() - getSession() is redundant
    const { data: { user } } = await authClient.auth.getUser();
    
    // Log only in development and only if user exists
    if (process.env.NODE_ENV === 'development' && user) {
      console.log('[Middleware] User found:', user.id);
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
     * Match only page routes, exclude:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - api/* (API routes handle their own auth)
     * - Static file extensions
     */
    '/((?!_next/static|_next/image|favicon.ico|api/|.*\\.ico|.*\\.png|.*\\.jpg|.*\\.jpeg|.*\\.gif|.*\\.svg|.*\\.webp|.*\\.css|.*\\.js|.*\\.woff|.*\\.woff2|.*\\.ttf|.*\\.eot).*)',
  ],
};

