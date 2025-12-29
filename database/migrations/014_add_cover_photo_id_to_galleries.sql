-- Add cover_photo_id column to galleries table
-- This allows galleries to have a designated cover photo

SET search_path TO api, public;

ALTER TABLE galleries
ADD COLUMN IF NOT EXISTS cover_photo_id UUID REFERENCES photos(id) ON DELETE SET NULL;

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_galleries_cover_photo_id ON galleries(cover_photo_id);

-- Add comment for documentation
COMMENT ON COLUMN galleries.cover_photo_id IS 'Reference to the photo used as the gallery cover image';

