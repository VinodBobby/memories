-- Add RLS policies for service_role to SELECT from galleries and photos
-- This is needed for metadata generation for anonymous users (social media crawlers)
-- Even though service_role has GRANT SELECT, RLS policies still apply and need explicit policies
SET search_path TO api, public;

-- Drop existing policies if they exist (to allow re-running migration)
DROP POLICY IF EXISTS "Service role can view galleries" ON api.galleries;
DROP POLICY IF EXISTS "Service role can view photos" ON api.photos;

-- Create SELECT policy for galleries
-- This allows service_role to read gallery metadata for social media crawlers
CREATE POLICY "Service role can view galleries"
  ON api.galleries FOR SELECT
  TO service_role
  USING (true);

-- Create SELECT policy for photos
-- This allows service_role to read photo metadata for gallery cover images
CREATE POLICY "Service role can view photos"
  ON api.photos FOR SELECT
  TO service_role
  USING (true);

