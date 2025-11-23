import { NextRequest, NextResponse } from 'next/server';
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

/**
 * Create a user record in the users table
 * This is called after user registration to create the application user record
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId } = body;

    if (!userId) {
      return NextResponse.json(
        { error: 'Missing userId' },
        { status: 400 }
      );
    }

    // Use service role key to bypass RLS for user creation
    const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
    const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;
    
    if (!databaseUrl) {
      return NextResponse.json(
        { error: 'Database URL not configured' },
        { status: 500 }
      );
    }

    // Prefer service role key, fallback to anon key
    const supabaseKey = serviceRoleKey || process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;
    if (!supabaseKey) {
      return NextResponse.json(
        { error: 'Database key not configured' },
        { status: 500 }
      );
    }

    const db = createClient(databaseUrl, supabaseKey, supabaseDbOptions);
    
    // Try RPC function first (uses SECURITY DEFINER to bypass RLS)
    const { error: rpcError } = await db.rpc('create_default_user', {
      user_id_param: userId,
    });

    // Fallback: direct insert if RPC fails
    if (rpcError) {
      const { error: insertError } = await db
        .from('users')
        .insert({
          id: userId,
          role: 'user',
        })
        .select()
        .single();

      if (insertError) {
        // If user already exists (unique constraint), that's okay
        if (insertError.code === '23505') {
          return NextResponse.json({ success: true, message: 'User record already exists' });
        }
        
        console.error('Error creating user record:', insertError);
        return NextResponse.json(
          { error: insertError.message || 'Failed to create user record' },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error in create user endpoint:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create user record' },
      { status: 500 }
    );
  }
}

