-- Allow any authenticated user to insert photos
-- No restrictions - if you're logged in, you can upload
-- 
-- Note: This migration sets up the authenticated user policy.
-- Migration 009 will add the service_role policy alongside this one.
-- Both policies will coexist and work together.

SET search_path TO api, public;

-- Drop old/conflicting INSERT policies on photos
-- (Service role policy will be recreated in migration 009)
DROP POLICY IF EXISTS "Users can create photos in their galleries" ON api.photos;
DROP POLICY IF EXISTS "Anyone can create photos" ON api.photos;
DROP POLICY IF EXISTS "Authenticated users can create photos" ON api.photos;
DROP POLICY IF EXISTS "Service role can create photos" ON api.photos;

-- Create policy: any authenticated user can insert photos
CREATE POLICY "Authenticated users can create photos"
  ON api.photos FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Grant INSERT permission to authenticated users
GRANT INSERT ON api.photos TO authenticated;

