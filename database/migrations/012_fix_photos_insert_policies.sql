-- Fix photos INSERT policies - drop old restrictive policy and ensure correct ones exist
-- The old policy "Users can create photos in their galleries" targets {public} role
-- and has restrictive checks. This migration ensures only the correct policies exist.

SET search_path TO api, public;

-- Drop the old restrictive policy from migration 001 (targets public role)
-- Try dropping from both schemas in case it was created without schema prefix
DROP POLICY IF EXISTS "Users can create photos in their galleries" ON api.photos;
DROP POLICY IF EXISTS "Users can create photos in their galleries" ON public.photos;

-- Drop any other old/conflicting policies from both schemas
DROP POLICY IF EXISTS "Anyone can create photos" ON api.photos;
DROP POLICY IF EXISTS "Anyone can create photos" ON public.photos;

-- Ensure the correct policies exist (from migrations 007 and 008)

-- Policy for authenticated users (migration 007)
DROP POLICY IF EXISTS "Authenticated users can create photos" ON api.photos;
CREATE POLICY "Authenticated users can create photos"
  ON api.photos FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Policy for service_role (migration 008)
DROP POLICY IF EXISTS "Service role can create photos" ON api.photos;
CREATE POLICY "Service role can create photos"
  ON api.photos FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Ensure grants are in place
GRANT INSERT ON api.photos TO authenticated;
GRANT INSERT ON api.photos TO service_role;

-- Verify RLS is enabled
ALTER TABLE api.photos ENABLE ROW LEVEL SECURITY;

-- Verification query (uncomment to verify):
-- SELECT 
--   schemaname,
--   tablename,
--   policyname,
--   roles,
--   cmd,
--   with_check
-- FROM pg_policies
-- WHERE tablename = 'photos' AND cmd = 'INSERT'
-- ORDER BY policyname;

-- Expected result after this migration:
-- 1. Policy "Authenticated users can create photos" for role 'authenticated'
-- 2. Policy "Service role can create photos" for role 'service_role'
-- 3. NO policy for 'public' role

