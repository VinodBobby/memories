-- Ensure api schema and search path
CREATE SCHEMA IF NOT EXISTS api;
SET search_path TO api, public;

-- Create a SECURITY DEFINER function to check if user is admin
-- This bypasses RLS to avoid infinite recursion
CREATE OR REPLACE FUNCTION is_admin(user_id_param UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM users
    WHERE id = user_id_param AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION is_admin(UUID) TO authenticated;

-- Add admin policies for galleries UPDATE (soft delete)
-- This allows admins to update/delete any gallery
-- Note: Using galleries (not api.galleries) because search_path is set
CREATE POLICY "Admins can update any gallery"
  ON galleries FOR UPDATE
  USING (is_admin(auth.uid()))
  WITH CHECK (is_admin(auth.uid()));

-- Add admin policy for galleries SELECT
-- This allows admins to view any gallery (for management purposes)
CREATE POLICY "Admins can view any gallery"
  ON galleries FOR SELECT
  USING (is_admin(auth.uid()));

-- Add admin policies for photos UPDATE (soft delete)
-- This allows admins to update/delete any photo
CREATE POLICY "Admins can update any photo"
  ON photos FOR UPDATE
  USING (is_admin(auth.uid()))
  WITH CHECK (is_admin(auth.uid()));

-- Add admin policy for photos SELECT
-- This allows admins to view any photo (for management purposes)
CREATE POLICY "Admins can view any photo"
  ON photos FOR SELECT
  USING (is_admin(auth.uid()));

