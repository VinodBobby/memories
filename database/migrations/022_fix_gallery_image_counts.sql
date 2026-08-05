-- Fix image counts for rows whose metadata JSON is NULL.
-- In PostgreSQL, false OR NULL evaluates to NULL, so the previous NOT
-- expression excluded image/jpeg rows from image_count.

SET search_path TO api, public;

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
        AND NOT (p.mime_type LIKE 'video/%' OR COALESCE(p.metadata->>'media_type', '') = 'video')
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
    WHERE gallery_id = OLD.gallery_id AND is_deleted = false;
    UPDATE api.galleries
    SET photo_count = total_count, image_count = images_count, video_count = videos_count
    WHERE id = OLD.gallery_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.gallery_id IS DISTINCT FROM NEW.gallery_id THEN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE NOT (mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')),
           COUNT(*) FILTER (WHERE mime_type LIKE 'video/%' OR COALESCE(metadata->>'media_type', '') = 'video')
    INTO total_count, images_count, videos_count
    FROM api.photos
    WHERE gallery_id = OLD.gallery_id AND is_deleted = false;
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
    WHERE gallery_id = NEW.gallery_id AND is_deleted = false;
    UPDATE api.galleries
    SET photo_count = total_count, image_count = images_count, video_count = videos_count
    WHERE id = NEW.gallery_id;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
