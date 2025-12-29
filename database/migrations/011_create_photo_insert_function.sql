-- Create a SECURITY DEFINER function to insert photos
-- This function bypasses RLS completely, regardless of the client role
-- This is more reliable than relying on service_role bypassing RLS through REST API

SET search_path TO api, public;

-- Drop function if it exists
DROP FUNCTION IF EXISTS api.insert_photo(
  p_gallery_id UUID,
  p_user_id UUID,
  p_original_filename VARCHAR,
  p_storage_path VARCHAR,
  p_webp_path VARCHAR,
  p_thumbnail_path VARCHAR,
  p_width INTEGER,
  p_height INTEGER,
  p_file_size BIGINT,
  p_mime_type VARCHAR,
  p_metadata JSONB
);

-- Create the function with SECURITY DEFINER to bypass RLS
CREATE OR REPLACE FUNCTION api.insert_photo(
  p_gallery_id UUID,
  p_user_id UUID,
  p_original_filename VARCHAR,
  p_storage_path VARCHAR,
  p_webp_path VARCHAR,
  p_thumbnail_path VARCHAR,
  p_width INTEGER,
  p_height INTEGER,
  p_file_size BIGINT,
  p_mime_type VARCHAR,
  p_metadata JSONB DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  gallery_id UUID,
  user_id UUID,
  original_filename VARCHAR,
  storage_path VARCHAR,
  webp_path VARCHAR,
  thumbnail_path VARCHAR,
  width INTEGER,
  height INTEGER,
  file_size BIGINT,
  mime_type VARCHAR,
  metadata JSONB,
  is_deleted BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, public
AS $$
BEGIN
  -- Insert the photo and return it (bypasses RLS because of SECURITY DEFINER)
  RETURN QUERY
  INSERT INTO api.photos (
    gallery_id,
    user_id,
    original_filename,
    storage_path,
    webp_path,
    thumbnail_path,
    width,
    height,
    file_size,
    mime_type,
    metadata
  ) VALUES (
    p_gallery_id,
    p_user_id,
    p_original_filename,
    p_storage_path,
    p_webp_path,
    p_thumbnail_path,
    p_width,
    p_height,
    p_file_size,
    p_mime_type,
    p_metadata
  )
  RETURNING
    api.photos.id,
    api.photos.gallery_id,
    api.photos.user_id,
    api.photos.original_filename,
    api.photos.storage_path,
    api.photos.webp_path,
    api.photos.thumbnail_path,
    api.photos.width,
    api.photos.height,
    api.photos.file_size,
    api.photos.mime_type,
    api.photos.metadata,
    api.photos.is_deleted,
    api.photos.created_at,
    api.photos.updated_at,
    api.photos.deleted_at;
END;
$$;

-- Grant execute permission to service_role and authenticated users
GRANT EXECUTE ON FUNCTION api.insert_photo(
  UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER, BIGINT, VARCHAR, JSONB
) TO service_role;

GRANT EXECUTE ON FUNCTION api.insert_photo(
  UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER, BIGINT, VARCHAR, JSONB
) TO authenticated;

-- Add comment explaining the function
COMMENT ON FUNCTION api.insert_photo IS 'Inserts a photo record bypassing RLS. Uses SECURITY DEFINER to ensure RLS policies do not block the insert operation.';

