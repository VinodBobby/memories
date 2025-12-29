-- Fix RLS policies on users table to use is_admin function
-- This resolves circular dependency where policies query users table
-- which is itself protected by RLS

SET search_path TO api, public;

-- Ensure is_admin function exists (from previous migrations)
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

-- Drop existing admin policies on users table
DROP POLICY IF EXISTS "Admins can view all users" ON api.users;
DROP POLICY IF EXISTS "Admins can create any user record" ON api.users;
DROP POLICY IF EXISTS "Admins can update user records" ON api.users;

-- Recreate policies using is_admin function to avoid circular dependency
CREATE POLICY "Admins can view all users"
  ON api.users FOR SELECT
  USING (api.is_admin(auth.uid()));

CREATE POLICY "Admins can create any user record"
  ON api.users FOR INSERT
  WITH CHECK (api.is_admin(auth.uid()));

CREATE POLICY "Admins can update user records"
  ON api.users FOR UPDATE
  USING (api.is_admin(auth.uid()))
  WITH CHECK (api.is_admin(auth.uid()));

