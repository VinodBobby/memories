import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { createClient } from '@supabase/supabase-js';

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

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const type = requestUrl.searchParams.get('type');
  const error = requestUrl.searchParams.get('error');
  const errorDescription = requestUrl.searchParams.get('error_description');

  // Handle OAuth errors from provider
  if (error) {
    console.error('OAuth error:', error, errorDescription);
    const errorMessage = errorDescription || error || 'Authentication failed';
    return NextResponse.redirect(
      new URL(`/auth/login?error=${encodeURIComponent(errorMessage)}`, requestUrl.origin)
    );
  }

  if (!code) {
    return NextResponse.redirect(
      new URL('/auth/login?error=missing_code', requestUrl.origin)
    );
  }

  try {
    const auth = await createAuthServer();
    const { data, error: exchangeError } = await auth.auth.exchangeCodeForSession(code);
    
    if (exchangeError) {
      console.error('Error exchanging code for session:', exchangeError);
      return NextResponse.redirect(
        new URL(`/auth/login?error=${encodeURIComponent(exchangeError.message)}`, requestUrl.origin)
      );
    }

    // Handle password recovery - redirect to reset password page
    if (type === 'recovery' || type === 'password_recovery') {
      return NextResponse.redirect(new URL('/auth/reset-password', requestUrl.origin));
    }
    
    // Create user record in users table if it doesn't exist (for OAuth signups)
    if (data.user) {
      try {
        // Use service role key to bypass RLS
        const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
        const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;
        const supabaseKey = serviceRoleKey || process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;
        
        if (databaseUrl && supabaseKey) {
          const db = createClient(databaseUrl, supabaseKey, supabaseDbOptions);
          
          // Try RPC function first
          const { error: rpcError } = await db.rpc('create_default_user', {
            user_id_param: data.user.id,
          });

          // Fallback: direct insert if RPC fails
          if (rpcError) {
            const { error: insertError } = await db
              .from('users')
              .insert({
                id: data.user.id,
                role: 'user',
              })
              .select()
              .single();

            // Ignore if user already exists (unique constraint violation)
            if (insertError && insertError.code !== '23505') {
              console.error('Error creating user record in callback:', insertError);
            }
          }
        }
      } catch (error: any) {
        // Ignore if user already exists
        if (error.code !== '23505') {
          console.error('Error creating user record in callback:', error);
        }
      }
    }

    return NextResponse.redirect(new URL('/galleries', requestUrl.origin));
  } catch (error: any) {
    console.error('Unexpected error in OAuth callback:', error);
    return NextResponse.redirect(
      new URL(`/auth/login?error=${encodeURIComponent(error.message || 'Authentication failed')}`, requestUrl.origin)
    );
  }
}
