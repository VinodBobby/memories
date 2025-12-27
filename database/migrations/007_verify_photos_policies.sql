-- Verification script to check current photos INSERT policies
-- Run this to see what policies are currently active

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

-- Check if RLS is enabled
SELECT 
  schemaname,
  tablename,
  rowsecurity as rls_enabled
FROM pg_tables
WHERE schemaname = 'api' AND tablename = 'photos';

