-- Fix for admin policies not working
-- Run this if admins cannot see all galleries
-- This updates the is_admin function and policies to use explicit schema references

SET search_path TO api, public;

-- Recreate the is_admin function with explicit schema references
CREATE OR REPLACE FUNCTION api.is_admin(user_id_param UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM api.users
    WHERE id = user_id_param AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION api.is_admin(UUID) TO authenticated;

-- Drop and recreate policies with explicit schema references
DROP POLICY IF EXISTS "Admins can update any gallery" ON api.galleries;
DROP POLICY IF EXISTS "Admins can view any gallery" ON api.galleries;
DROP POLICY IF EXISTS "Admins can update any photo" ON api.photos;
DROP POLICY IF EXISTS "Admins can view any photo" ON api.photos;

-- Recreate policies
CREATE POLICY "Admins can update any gallery"
  ON api.galleries FOR UPDATE
  USING (api.is_admin(auth.uid()))
  WITH CHECK (api.is_admin(auth.uid()));

CREATE POLICY "Admins can view any gallery"
  ON api.galleries FOR SELECT
  USING (api.is_admin(auth.uid()));

CREATE POLICY "Admins can update any photo"
  ON api.photos FOR UPDATE
  USING (api.is_admin(auth.uid()))
  WITH CHECK (api.is_admin(auth.uid()));

CREATE POLICY "Admins can view any photo"
  ON api.photos FOR SELECT
  USING (api.is_admin(auth.uid()));

