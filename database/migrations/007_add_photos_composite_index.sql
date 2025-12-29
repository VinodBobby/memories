-- Composite index for photos query performance
-- Optimizes queries filtering by gallery_id, is_deleted, and ordering by created_at
CREATE INDEX IF NOT EXISTS idx_photos_gallery_deleted_created 
ON api.photos(gallery_id, is_deleted, created_at ASC);

