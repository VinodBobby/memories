import fetch from 'cross-fetch';
import { Buffer } from 'node:buffer';
import { createClient } from '@supabase/supabase-js';
import type { Photo } from '@memories/shared';

const databaseSchema = process.env.DATABASE_SCHEMA || 'api';

function decodeJwtPayload(token: string) {
  const segments = token.split('.');
  if (segments.length < 2) {
    throw new Error('Malformed JWT');
  }

  const payload = Buffer.from(segments[1], 'base64url').toString('utf8');
  return JSON.parse(payload) as Record<string, unknown>;
}

function assertServiceRoleKey(key: string) {
  try {
    const payload = decodeJwtPayload(key);
    const role = payload.role;

    if (role !== 'service_role') {
      throw new Error(`Expected JWT role "service_role" but received "${role}"`);
    }
  } catch (error) {
    const details = error instanceof Error ? error.message : 'Unknown error';
    throw new Error(`Invalid DATABASE_SERVICE_ROLE_KEY: ${details}`);
  }
}

function getServiceRoleClient() {
  const databaseUrl = process.env.DATABASE_URL;
  const databaseServiceKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl || !databaseServiceKey) {
    const currentDir = process.cwd();
    const envHint = currentDir.includes('packages/image-service')
      ? 'packages/image-service/.env.local or root .env.local'
      : 'root .env.local or packages/image-service/.env.local';
    
    throw new Error(
      `Missing DATABASE_URL or DATABASE_SERVICE_ROLE_KEY environment variables.\n` +
      `  Current directory: ${currentDir}\n` +
      `  Please check your .env.local file at: ${envHint}\n` +
      `  Make sure the values are not placeholders (e.g., "your-local-service-role-key")`
    );
  }

  assertServiceRoleKey(databaseServiceKey);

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
let supabase: ReturnType<typeof getServiceRoleClient> | null = null;

export function getClient() {
  if (!supabase) {
    supabase = getServiceRoleClient();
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
  params: CreatePhotoRecordParams
): Promise<Photo> {
  // Always use service role client - bypasses RLS
  const client = getClient();
  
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
    console.error('[DB Client] Photo insert error:', {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
      gallery_id: params.gallery_id,
      user_id: params.user_id,
    });
    throw new Error(`Failed to create photo record: ${error.message}`);
  }

  return data;
}

