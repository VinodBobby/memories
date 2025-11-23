import { NextRequest, NextResponse } from 'next/server';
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

/**
 * Server-side login endpoint
 * This ensures cookies are set server-side before redirect
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
    const databaseAnonKey = process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;

    if (!databaseUrl || !databaseAnonKey) {
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }

    // Create redirect response first so cookies can be set on it
    const redirectResponse = NextResponse.redirect(
      new URL('/galleries', request.url),
      { status: 302 }
    );

    const authClient = createServerClient(databaseUrl, databaseAnonKey, {
      ...supabaseDbOptions,
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name, value, options) {
          redirectResponse.cookies.set(name, value, {
            ...options,
            sameSite: 'lax',
            path: '/',
          });
        },
        remove(name, options) {
          redirectResponse.cookies.delete({
            name,
            ...options,
            path: '/',
          });
        },
      },
    });

    const { data, error } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }

    if (!data.session) {
      return NextResponse.json(
        { error: 'Failed to create session' },
        { status: 500 }
      );
    }

    // Return redirect response with cookies already set by setAll
    // The cookies are set on redirectResponse via the setAll callback
    return redirectResponse;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Login failed' },
      { status: 500 }
    );
  }
}

