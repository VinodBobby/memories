-- Ensure api schema and search path
CREATE SCHEMA IF NOT EXISTS api;
SET search_path TO api, public;

-- Create a SECURITY DEFINER function to check if user is admin
-- This bypasses RLS to avoid infinite recursion
-- Explicitly use api.users to ensure correct schema resolution
-- Function must be in api schema for RLS policies to find it
CREATE OR REPLACE FUNCTION api.is_admin(user_id_param UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM api.users
    WHERE id = user_id_param AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION api.is_admin(UUID) TO authenticated;

-- Drop existing admin policies if they exist (to allow re-running migration)
DROP POLICY IF EXISTS "Admins can update any gallery" ON api.galleries;
DROP POLICY IF EXISTS "Admins can view any gallery" ON api.galleries;
DROP POLICY IF EXISTS "Admins can update any photo" ON api.photos;
DROP POLICY IF EXISTS "Admins can view any photo" ON api.photos;

-- Add admin policies for galleries UPDATE (soft delete)
-- This allows admins to update/delete any gallery
CREATE POLICY "Admins can update any gallery"
  ON api.galleries FOR UPDATE
  USING (api.is_admin(auth.uid()))
  WITH CHECK (api.is_admin(auth.uid()));

-- Add admin policy for galleries SELECT
-- This allows admins to view any gallery (for management purposes)
CREATE POLICY "Admins can view any gallery"
  ON api.galleries FOR SELECT
  USING (api.is_admin(auth.uid()));

-- Add admin policies for photos UPDATE (soft delete)
-- This allows admins to update/delete any photo
CREATE POLICY "Admins can update any photo"
  ON api.photos FOR UPDATE
  USING (api.is_admin(auth.uid()))
  WITH CHECK (api.is_admin(auth.uid()));

-- Add admin policy for photos SELECT
-- This allows admins to view any photo (for management purposes)
CREATE POLICY "Admins can view any photo"
  ON api.photos FOR SELECT
  USING (api.is_admin(auth.uid()));

