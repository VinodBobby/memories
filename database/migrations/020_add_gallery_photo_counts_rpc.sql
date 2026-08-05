-- Fetch photo counts for a batch of galleries after gallery tiles render.
-- The owner/admin condition prevents callers from requesting another user's counts.

SET search_path TO api, public;

CREATE OR REPLACE FUNCTION api.get_gallery_photo_counts(p_gallery_ids UUID[])
RETURNS TABLE (
  gallery_id UUID,
  photo_count BIGINT
)
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = api, public
AS $$
  SELECT
    g.id AS gallery_id,
    COUNT(p.id) AS photo_count
  FROM api.galleries g
  LEFT JOIN api.photos p
    ON p.gallery_id = g.id
   AND p.is_deleted = false
  WHERE g.id = ANY(p_gallery_ids)
    AND g.is_deleted = false
    AND (
      g.user_id = auth.uid()
      OR api.is_admin(auth.uid())
    )
  GROUP BY g.id;
$$;

REVOKE ALL ON FUNCTION api.get_gallery_photo_counts(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.get_gallery_photo_counts(UUID[]) TO authenticated;

-- Remove the count calculation from the landing-page summary path. Existing
-- installations may already have migration 019 applied, so replace the
-- function body here as well as in that migration.
CREATE OR REPLACE FUNCTION api.list_gallery_summaries()
RETURNS TABLE (
  id UUID,
  user_id UUID,
  name VARCHAR,
  description TEXT,
  event_date TIMESTAMPTZ,
  allow_public_upload BOOLEAN,
  allow_downloads BOOLEAN,
  is_deleted BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  cover_photo_id UUID,
  photo_count BIGINT,
  cover_photo JSONB
)
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = api, public
AS $$
  SELECT
    g.id,
    g.user_id,
    g.name,
    g.description,
    g.event_date,
    g.allow_public_upload,
    g.allow_downloads,
    g.is_deleted,
    g.created_at,
    g.updated_at,
    g.deleted_at,
    g.cover_photo_id,
    NULL::BIGINT AS photo_count,
    cover.cover_photo
  FROM api.galleries g
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object(
      'id', candidate.id,
      'webp_path', candidate.webp_path,
      'thumbnail_path', candidate.thumbnail_path,
      'storage_path', candidate.storage_path
    ) AS cover_photo
    FROM (
      SELECT p.id, p.webp_path, p.thumbnail_path, p.storage_path, p.created_at, 0 AS priority
      FROM api.photos p
      WHERE p.id = g.cover_photo_id
        AND p.is_deleted = false
        AND (p.mime_type IS NULL OR p.mime_type NOT LIKE 'video/%')
      UNION ALL
      SELECT p.id, p.webp_path, p.thumbnail_path, p.storage_path, p.created_at, 1 AS priority
      FROM api.photos p
      WHERE p.gallery_id = g.id
        AND p.is_deleted = false
        AND (p.mime_type IS NULL OR p.mime_type NOT LIKE 'video/%')
    ) candidate
    ORDER BY candidate.priority, candidate.created_at ASC, candidate.id
    LIMIT 1
  ) cover ON true
  WHERE g.is_deleted = false
    AND (g.user_id = auth.uid() OR api.is_admin(auth.uid()))
  ORDER BY g.created_at DESC;
$$;
