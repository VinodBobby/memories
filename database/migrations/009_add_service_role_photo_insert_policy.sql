-- Allow image-service (service_role) inserts that bypass user policies
-- This policy works alongside the authenticated user policy from migration 008
-- Both policies coexist: authenticated users can insert, and service_role can insert
SET search_path TO api, public;

-- Drop only the service_role policy if it exists (don't touch authenticated policy)
DROP POLICY IF EXISTS "Service role can create photos" ON api.photos;

-- Create policy for service_role policy
-- Note: Migration 008 already created "Authenticated users can create photos" policy
--      Both policies will coexist and work together
CREATE POLICY "Service role can create photos"
  ON api.photos FOR INSERT
  TO service_role
  WITH CHECK (true);

-- Grant INSERT permission to service_role
GRANT INSERT ON api.photos TO service_role;


