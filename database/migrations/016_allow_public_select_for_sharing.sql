-- Allow anonymous (public) SELECT for galleries/photos so shared links and social crawlers can render previews.
-- NOTE: This makes all non-deleted galleries and photos readable by anyone with the URL/anon key.

SET search_path TO api, public;

-- Galleries: public read (non-deleted)
DROP POLICY IF EXISTS "Public can view galleries" ON api.galleries;
CREATE POLICY "Public can view galleries"
  ON api.galleries FOR SELECT
  TO public
  USING (is_deleted = false);

-- Photos: public read (non-deleted) for photos belonging to non-deleted galleries
DROP POLICY IF EXISTS "Public can view photos" ON api.photos;
CREATE POLICY "Public can view photos"
  ON api.photos FOR SELECT
  TO public
  USING (
    is_deleted = false
    AND gallery_id IN (
      SELECT id FROM api.galleries WHERE is_deleted = false
    )
  );


