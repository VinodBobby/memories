-- Allow any authenticated user or service role to insert photos
-- This removes the restriction that only gallery owners can upload photos
-- Still requires the gallery to exist and not be deleted

SET search_path TO api, public;

-- Drop the existing restrictive policy
DROP POLICY IF EXISTS "Users can create photos in their galleries" ON api.photos;

-- Create a new policy that allows any authenticated user to insert photos
-- The gallery must exist and not be deleted, but the user doesn't need to own it
-- Also allows service role (when auth.uid() IS NULL) to insert
CREATE POLICY "Anyone can create photos"
  ON api.photos FOR INSERT
  WITH CHECK (
    gallery_id IN (
      SELECT id FROM api.galleries WHERE is_deleted = false
    )
  );

