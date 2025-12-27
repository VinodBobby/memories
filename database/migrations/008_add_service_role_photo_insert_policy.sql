-- Allow image-service (service_role) inserts that bypass user policies
SET search_path TO api, public;

DROP POLICY IF EXISTS "Service role can create photos" ON api.photos;

CREATE POLICY "Service role can create photos"
  ON api.photos FOR INSERT
  TO service_role
  WITH CHECK (true);

GRANT INSERT ON api.photos TO service_role;


