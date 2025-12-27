-- Verification script to ensure both authenticated and service_role can insert photos
-- Run this to verify all INSERT policies are active

SET search_path TO api, public;

-- Check all INSERT policies on photos table
SELECT 
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE tablename = 'photos' AND cmd = 'INSERT'
ORDER BY policyname;

-- Verify grants for INSERT
SELECT 
  grantee,
  privilege_type,
  is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'api' 
  AND table_name = 'photos' 
  AND privilege_type = 'INSERT'
ORDER BY grantee;

-- Expected results:
-- 1. Policy "Authenticated users can create photos" for role 'authenticated'
-- 2. Policy "Service role can create photos" for role 'service_role'
-- 3. GRANT INSERT to both 'authenticated' and 'service_role'

