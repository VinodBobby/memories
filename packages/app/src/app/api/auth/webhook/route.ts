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
 * Webhook endpoint to handle user creation events
 * This should be called by your auth provider when a new user is created
 * 
 * For Supabase, you can set this up in the Dashboard:
 * Database > Webhooks > New Webhook
 * - Table: auth.users
 * - Events: INSERT
 * - HTTP Request: POST to this endpoint
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    
    // Verify webhook secret if needed
    const webhookSecret = request.headers.get('x-webhook-secret');
    const expectedSecret = process.env.WEBHOOK_SECRET;
    
    if (expectedSecret && webhookSecret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Handle different webhook formats
    const userId = body.record?.id || body.user?.id || body.id;
    
    if (!userId) {
      return NextResponse.json(
        { error: 'Missing user ID in webhook payload' },
        { status: 400 }
      );
    }

    // Create default 'user' role for new user
    // Use service role key to bypass RLS if available
    const databaseUrl = process.env.NEXT_PUBLIC_DATABASE_URL;
    const serviceRoleKey = process.env.DATABASE_SERVICE_ROLE_KEY;
    
    if (!databaseUrl) {
      return NextResponse.json(
        { error: 'Database URL not configured' },
        { status: 500 }
      );
    }

    // Use service role if available, otherwise use anon key (will rely on RLS)
    const supabaseKey = serviceRoleKey || process.env.NEXT_PUBLIC_DATABASE_ANON_KEY;
    if (!supabaseKey) {
      return NextResponse.json(
        { error: 'Database key not configured' },
        { status: 500 }
      );
    }

    const db = createClient(databaseUrl, supabaseKey, supabaseDbOptions);
    
    // Try RPC function first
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
        // If role already exists, that's okay
        if (insertError.code !== '23505') {
          console.error('Error creating user role:', insertError);
          return NextResponse.json(
            { error: 'Failed to create user role' },
            { status: 500 }
          );
        }
      }
    }

    return NextResponse.json({ success: true, userId });
  } catch (error) {
    console.error('Webhook error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Webhook processing failed' },
      { status: 500 }
    );
  }
}

