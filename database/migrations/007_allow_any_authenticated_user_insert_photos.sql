-- Allow any authenticated user to insert photos
-- No restrictions - if you're logged in, you can upload

SET search_path TO api, public;

-- Drop ALL existing INSERT policies on photos
DROP POLICY IF EXISTS "Users can create photos in their galleries" ON api.photos;
DROP POLICY IF EXISTS "Anyone can create photos" ON api.photos;
DROP POLICY IF EXISTS "Authenticated users can create photos" ON api.photos;
DROP POLICY IF EXISTS "Service role can create photos" ON api.photos;

-- Simple policy: any authenticated user can insert photos
CREATE POLICY "Authenticated users can create photos"
  ON api.photos FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Grant INSERT permission to authenticated users
GRANT INSERT ON api.photos TO authenticated;

