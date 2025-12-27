import fetch from 'cross-fetch';
import { createClient } from '@supabase/supabase-js';
import type { Photo } from '@memories/shared';

const databaseSchema = process.env.DATABASE_SCHEMA || 'api';

function getSupabaseClient(userToken?: string) {
  const databaseUrl = process.env.DATABASE_URL;
  const databaseAnonKey = process.env.DATABASE_ANON_KEY;
  const databaseServiceKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl) {
    const currentDir = process.cwd();
    const envHint = currentDir.includes('packages/image-service')
      ? 'packages/image-service/.env.local or root .env.local'
      : 'root .env.local or packages/image-service/.env.local';
    
    throw new Error(
      `Missing DATABASE_URL environment variable.\n` +
      `  Current directory: ${currentDir}\n` +
      `  Please check your .env.local file at: ${envHint}\n` +
      `  Make sure the values are not placeholders (e.g., "your-local-service-role-key")`
    );
  }

  // If user token is provided, use it with anon key for authenticated requests
  // This allows RLS policies to work correctly
  if (userToken && databaseAnonKey) {
    const client = createClient(databaseUrl, databaseAnonKey, {
      db: {
        schema: databaseSchema,
      },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
      global: {
        fetch: (url, options = {}) => {
          return fetch(url, {
            ...options,
            headers: {
              ...options.headers,
              'Content-Profile': databaseSchema,
              Authorization: `Bearer ${userToken}`,
            },
          });
        },
      },
    });
    return client;
  }

  // Fallback to service role key if no user token (for backward compatibility)
  if (!databaseServiceKey) {
    const currentDir = process.cwd();
    const envHint = currentDir.includes('packages/image-service')
      ? 'packages/image-service/.env.local or root .env.local'
      : 'root .env.local or packages/image-service/.env.local';
    
    throw new Error(
      `Missing DATABASE_SERVICE_ROLE_KEY or DATABASE_ANON_KEY environment variables.\n` +
      `  Current directory: ${currentDir}\n` +
      `  Please check your .env.local file at: ${envHint}\n` +
      `  Make sure the values are not placeholders (e.g., "your-local-service-role-key")`
    );
  }

  return createClient(databaseUrl, databaseServiceKey, {
    db: {
      schema: databaseSchema,
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      fetch,
      headers: {
        'Content-Profile': databaseSchema,
      },
    },
  });
}

// Lazy initialization - only create client when needed
let supabase: ReturnType<typeof getSupabaseClient> | null = null;

export function getClient(userToken?: string) {
  // If user token is provided, create a new client with that token
  // Otherwise, reuse the existing client (service role)
  if (userToken) {
    return getSupabaseClient(userToken);
  }
  if (!supabase) {
    supabase = getSupabaseClient();
  }
  return supabase;
}

interface CreatePhotoRecordParams {
  gallery_id: string;
  user_id: string;
  original_filename: string;
  storage_path: string;
  webp_path: string;
  thumbnail_path: string;
  width: number;
  height: number;
  file_size: number;
  mime_type: string;
  metadata?: Record<string, unknown>;
}

export async function createPhotoRecord(
  params: CreatePhotoRecordParams,
  userToken?: string
): Promise<Photo> {
  const client = getClient(userToken);
  const { data, error } = await client
    .from('photos')
    .insert({
      gallery_id: params.gallery_id,
      user_id: params.user_id,
      original_filename: params.original_filename,
      storage_path: params.storage_path,
      webp_path: params.webp_path,
      thumbnail_path: params.thumbnail_path,
      width: params.width,
      height: params.height,
      file_size: params.file_size,
      mime_type: params.mime_type,
      metadata: params.metadata,
    })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to create photo record: ${error.message}`);
  }

  return data;
}

