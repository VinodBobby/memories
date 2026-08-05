-- Maintain active photo counts on galleries so the landing page never needs
-- to aggregate photos during rendering or while scrolling.

SET search_path TO api, public;

ALTER TABLE api.galleries
  ADD COLUMN IF NOT EXISTS photo_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS image_count BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_count BIGINT NOT NULL DEFAULT 0;

UPDATE api.galleries g
SET photo_count = counts.photo_count,
    image_count = counts.image_count,
    video_count = counts.video_count
FROM (
  SELECT
    g2.id,
    COUNT(p.id) AS photo_count,
    COUNT(p.id) FILTER (
      WHERE p.id IS NOT NULL
        AND NOT (
          p.mime_type LIKE 'video/%'
          OR COALESCE(p.metadata->>'media_type', '') = 'video'
        )
    ) AS image_count,
    COUNT(p.id) FILTER (
      WHERE p.mime_type LIKE 'video/%'
          OR COALESCE(p.metadata->>'media_type', '') = 'video'
    ) AS video_count
  FROM api.galleries g2
  LEFT JOIN api.photos p
    ON p.gallery_id = g2.id
   AND p.is_deleted = false
  GROUP BY g2.id
) counts
WHERE g.id = counts.id;

CREATE OR REPLACE FUNCTION api.refresh_gallery_photo_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, public
AS $$
DECLARE
  total_count BIGINT;
  images_count BIGINT;
  videos_count BIGINT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE NOT (mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')),
           COUNT(*) FILTER (WHERE mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')
    INTO total_count, images_count, videos_count
    FROM api.photos
    WHERE gallery_id = OLD.gallery_id
      AND is_deleted = false;

    UPDATE api.galleries
    SET photo_count = total_count, image_count = images_count, video_count = videos_count
    WHERE id = OLD.gallery_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.gallery_id IS DISTINCT FROM NEW.gallery_id THEN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE NOT (mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')),
           COUNT(*) FILTER (WHERE mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')
    INTO total_count, images_count, videos_count
    FROM api.photos
    WHERE gallery_id = OLD.gallery_id
      AND is_deleted = false;

    UPDATE api.galleries
    SET photo_count = total_count, image_count = images_count, video_count = videos_count
    WHERE id = OLD.gallery_id;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE NOT (mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')),
           COUNT(*) FILTER (WHERE mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')
    INTO total_count, images_count, videos_count
    FROM api.photos
    WHERE gallery_id = NEW.gallery_id
      AND is_deleted = false;

    UPDATE api.galleries
    SET photo_count = total_count, image_count = images_count, video_count = videos_count
    WHERE id = NEW.gallery_id;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS refresh_gallery_photo_count ON api.photos;

CREATE TRIGGER refresh_gallery_photo_count
  AFTER INSERT OR DELETE OR UPDATE OF gallery_id, is_deleted, mime_type, metadata ON api.photos
  FOR EACH ROW
  EXECUTE FUNCTION api.refresh_gallery_photo_count();

-- Replace the old summary function so it reads maintained count columns.
DROP FUNCTION IF EXISTS api.list_gallery_summaries();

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
  image_count BIGINT,
  video_count BIGINT,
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
    g.photo_count,
    g.image_count,
    g.video_count,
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

REVOKE ALL ON FUNCTION api.list_gallery_summaries() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.list_gallery_summaries() TO authenticated;
