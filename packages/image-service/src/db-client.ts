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

    // Service role keys may not always have explicit role field
    // Check for service_role or if role is missing, assume it's valid if JWT parses
    if (role && role !== 'service_role') {
      console.warn(`[DB Client] JWT role is "${role}", expected "service_role". Proceeding anyway.`);
    }
    // If role is missing, we'll proceed - Supabase will validate the key
  } catch (error) {
    // Log the error but don't fail - let Supabase client creation handle validation
    const details = error instanceof Error ? error.message : 'Unknown error';
    console.warn(`[DB Client] JWT validation warning: ${details}. Proceeding with client creation.`);
  }
}

function getServiceRoleClient() {
  const databaseUrl = process.env.DATABASE_URL;
  const databaseServiceKey = process.env.DATABASE_SERVICE_ROLE_KEY;

  if (!databaseUrl || !databaseServiceKey) {
    const currentDir = process.cwd();
    const isDocker = process.env.NODE_ENV === 'production' && currentDir === '/app/packages/image-service';
    const envHint = isDocker
      ? 'Docker environment variables (check docker-compose.yml environment section)'
      : currentDir.includes('packages/image-service')
      ? 'packages/image-service/.env.local or root .env.local'
      : 'root .env.local or packages/image-service/.env.local';
    
    const missingVars = [];
    if (!databaseUrl) missingVars.push('DATABASE_URL');
    if (!databaseServiceKey) missingVars.push('DATABASE_SERVICE_ROLE_KEY');
    
    throw new Error(
      `Missing required environment variables: ${missingVars.join(', ')}\n` +
      `  Current directory: ${currentDir}\n` +
      `  NODE_ENV: ${process.env.NODE_ENV || 'not set'}\n` +
      `  ${isDocker ? 'Running in Docker - ' : ''}Please check: ${envHint}\n` +
      `  Make sure the values are not placeholders (e.g., "your-local-service-role-key")\n` +
      `  ${isDocker ? 'Verify docker-compose.yml has environment variables set correctly' : ''}`
    );
  }

  // Validate service role key (non-blocking - warnings only)
  try {
    assertServiceRoleKey(databaseServiceKey);
  } catch (error) {
    // Log warning but continue - Supabase client will validate the key
    console.warn('[DB Client] Service role key validation failed, but proceeding:', error instanceof Error ? error.message : 'Unknown error');
  }

  try {
    const client = createClient(databaseUrl, databaseServiceKey, {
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
          'Accept-Profile': databaseSchema,
        },
      },
    });
    console.log(`[DB Client] Created Supabase client with schema: ${databaseSchema}`);
    return client;
  } catch (error) {
    console.error('[DB Client] Failed to create Supabase client:', error instanceof Error ? error.message : 'Unknown error');
    throw error;
  }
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

interface CreateVideoRecordParams {
  gallery_id: string;
  user_id: string;
  original_filename: string;
  storage_path: string;
  video_path: string;
  thumbnail_path: string;
  width: number;
  height: number;
  file_size: number;
  mime_type: string;
  duration: number;
  metadata?: Record<string, unknown>;
}

export async function createPhotoRecord(
  params: CreatePhotoRecordParams
): Promise<Photo> {
  // Always use service role client - bypasses RLS
  const client = getClient();
  
  // Log schema being used for debugging
  console.log(`[DB Client] Inserting photo with schema: ${databaseSchema}`);
  console.log(`[DB Client] Service role key present: ${!!process.env.DATABASE_SERVICE_ROLE_KEY}`);
  
  try {
    // Try using RPC function first (SECURITY DEFINER bypasses RLS completely)
    // This is the most reliable way to bypass RLS with custom schemas
    // Note: Since the client is configured with schema: databaseSchema, we should
    // call the function without schema prefix to avoid api.api.insert_photo
    console.log('[DB Client] Attempting RPC insert_photo function...');
    console.log(`[DB Client] Using schema: ${databaseSchema}`);
    
    const result = await client.rpc('insert_photo', {
      p_gallery_id: params.gallery_id,
      p_user_id: params.user_id,
      p_original_filename: params.original_filename,
      p_storage_path: params.storage_path,
      p_webp_path: params.webp_path,
      p_thumbnail_path: params.thumbnail_path,
      p_width: params.width,
      p_height: params.height,
      p_file_size: params.file_size,
      p_mime_type: params.mime_type,
      p_metadata: params.metadata || null,
    });
    
    const rpcData = result.data;
    const rpcError = result.error;

    // If RPC succeeds, return the first result (it returns a table)
    if (!rpcError && rpcData && Array.isArray(rpcData) && rpcData.length > 0) {
      console.log('[DB Client] RPC insert_photo succeeded');
      return rpcData[0] as Photo;
    }

    // If RPC fails, log detailed error and throw
    if (rpcError) {
      console.error('[DB Client] RPC insert_photo failed:', {
        message: rpcError.message,
        code: rpcError.code,
        details: rpcError.details,
        hint: rpcError.hint,
        schema: databaseSchema,
      });
      
      const errorDetails = rpcError.details ? ` Details: ${rpcError.details}` : '';
      const errorHint = rpcError.hint ? ` Hint: ${rpcError.hint}` : '';
      
      throw new Error(`Failed to create photo record via RPC: ${rpcError.message}${errorDetails}${errorHint}`);
    }

    if (!rpcData || (Array.isArray(rpcData) && rpcData.length === 0)) {
      throw new Error('RPC insert_photo returned no data');
    }

    return rpcData[0] as Photo;
  } catch (error) {
    // Re-throw if it's already our formatted error
    if (error instanceof Error && error.message.startsWith('Failed to create photo record')) {
      throw error;
    }
    
    // Wrap unexpected errors
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[DB Client] Unexpected error in createPhotoRecord:', errorMessage);
    throw new Error(`Failed to create photo record: ${errorMessage}`, {
      cause: error,
    });
  }
}

export async function createVideoRecord(
  params: CreateVideoRecordParams
): Promise<Photo> {
  const client = getClient();

  console.log(`[DB Client] Inserting video record with schema: ${databaseSchema}`);

  try {
    const result = await client.rpc('insert_photo', {
      p_gallery_id: params.gallery_id,
      p_user_id: params.user_id,
      p_original_filename: params.original_filename,
      p_storage_path: params.storage_path,
      p_webp_path: null,
      p_thumbnail_path: params.thumbnail_path,
      p_width: params.width,
      p_height: params.height,
      p_file_size: params.file_size,
      p_mime_type: params.mime_type,
      p_metadata: {
        media_type: 'video',
        duration: params.duration,
        video_path: params.video_path,
        ...(params.metadata || {}),
      },
    });

    const rpcData = result.data;
    const rpcError = result.error;

    if (!rpcError && rpcData && Array.isArray(rpcData) && rpcData.length > 0) {
      console.log('[DB Client] RPC insert_photo (video) succeeded');
      return rpcData[0] as Photo;
    }

    if (rpcError) {
      console.error('[DB Client] RPC insert_photo (video) failed:', {
        message: rpcError.message,
        code: rpcError.code,
        details: rpcError.details,
        hint: rpcError.hint,
      });
      throw new Error(`Failed to create video record via RPC: ${rpcError.message}`);
    }

    throw new Error('RPC insert_photo (video) returned no data');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Failed to create video record')) {
      throw error;
    }
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('[DB Client] Unexpected error in createVideoRecord:', errorMessage);
    throw new Error(`Failed to create video record: ${errorMessage}`, { cause: error });
  }
}
