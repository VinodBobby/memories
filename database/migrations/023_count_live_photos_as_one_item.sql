-- Count a Live Photo's still as the gallery item and exclude its paired MOV
-- component from the visible item and video totals.

SET search_path TO api, public;

CREATE OR REPLACE FUNCTION api.refresh_gallery_photo_counts_for(p_gallery_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, public
AS $$
BEGIN
  UPDATE api.galleries g
  SET photo_count = counts.photo_count,
      image_count = counts.image_count,
      video_count = counts.video_count
  FROM (
    SELECT
      COUNT(p.id) FILTER (
        WHERE NOT (
          COALESCE(p.metadata->>'live_photo_role', '') = 'motion'
          AND EXISTS (
            SELECT 1 FROM api.photos still
            WHERE still.gallery_id = p.gallery_id
              AND still.user_id = p.user_id
              AND still.is_deleted = false
              AND still.metadata->>'live_photo_id' = p.metadata->>'live_photo_id'
              AND still.metadata->>'live_photo_role' = 'still'
              AND lower(regexp_replace(still.original_filename, '[.][^.]*$', ''))
                = lower(regexp_replace(p.original_filename, '[.][^.]*$', ''))
          )
        )
      ) AS photo_count,
      COUNT(p.id) FILTER (
        WHERE NOT (
          COALESCE(p.metadata->>'live_photo_role', '') = 'motion'
          AND EXISTS (
            SELECT 1 FROM api.photos still
            WHERE still.gallery_id = p.gallery_id
              AND still.user_id = p.user_id
              AND still.is_deleted = false
              AND still.metadata->>'live_photo_id' = p.metadata->>'live_photo_id'
              AND still.metadata->>'live_photo_role' = 'still'
              AND lower(regexp_replace(still.original_filename, '[.][^.]*$', ''))
                = lower(regexp_replace(p.original_filename, '[.][^.]*$', ''))
          )
        )
          AND NOT (COALESCE(p.mime_type, '') LIKE 'video/%' OR COALESCE(p.metadata->>'media_type', '') = 'video')
      ) AS image_count,
      COUNT(p.id) FILTER (
        WHERE NOT (
          COALESCE(p.metadata->>'live_photo_role', '') = 'motion'
          AND EXISTS (
            SELECT 1 FROM api.photos still
            WHERE still.gallery_id = p.gallery_id
              AND still.user_id = p.user_id
              AND still.is_deleted = false
              AND still.metadata->>'live_photo_id' = p.metadata->>'live_photo_id'
              AND still.metadata->>'live_photo_role' = 'still'
              AND lower(regexp_replace(still.original_filename, '[.][^.]*$', ''))
                = lower(regexp_replace(p.original_filename, '[.][^.]*$', ''))
          )
        )
          AND (COALESCE(p.mime_type, '') LIKE 'video/%' OR COALESCE(p.metadata->>'media_type', '') = 'video')
      ) AS video_count
    FROM api.photos p
    WHERE p.gallery_id = p_gallery_id
      AND p.is_deleted = false
  ) counts
  WHERE g.id = p_gallery_id;
END;
$$;

REVOKE ALL ON FUNCTION api.refresh_gallery_photo_counts_for(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION api.refresh_gallery_photo_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = api, public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM api.refresh_gallery_photo_counts_for(OLD.gallery_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.gallery_id IS DISTINCT FROM NEW.gallery_id THEN
    PERFORM api.refresh_gallery_photo_counts_for(OLD.gallery_id);
  END IF;

  PERFORM api.refresh_gallery_photo_counts_for(NEW.gallery_id);
  RETURN NEW;
END;
$$;

UPDATE api.galleries g
SET photo_count = counts.photo_count,
    image_count = counts.image_count,
    video_count = counts.video_count
FROM (
  SELECT
    g2.id,
    COUNT(p.id) FILTER (
      WHERE NOT (
        COALESCE(p.metadata->>'live_photo_role', '') = 'motion'
        AND EXISTS (
          SELECT 1 FROM api.photos still
          WHERE still.gallery_id = p.gallery_id
            AND still.user_id = p.user_id
            AND still.is_deleted = false
            AND still.metadata->>'live_photo_id' = p.metadata->>'live_photo_id'
            AND still.metadata->>'live_photo_role' = 'still'
            AND lower(regexp_replace(still.original_filename, '[.][^.]*$', ''))
              = lower(regexp_replace(p.original_filename, '[.][^.]*$', ''))
        )
      )
    ) AS photo_count,
    COUNT(p.id) FILTER (
      WHERE NOT (
        COALESCE(p.metadata->>'live_photo_role', '') = 'motion'
        AND EXISTS (
          SELECT 1 FROM api.photos still
          WHERE still.gallery_id = p.gallery_id
            AND still.user_id = p.user_id
            AND still.is_deleted = false
            AND still.metadata->>'live_photo_id' = p.metadata->>'live_photo_id'
            AND still.metadata->>'live_photo_role' = 'still'
            AND lower(regexp_replace(still.original_filename, '[.][^.]*$', ''))
              = lower(regexp_replace(p.original_filename, '[.][^.]*$', ''))
        )
      )
        AND NOT (COALESCE(p.mime_type, '') LIKE 'video/%' OR COALESCE(p.metadata->>'media_type', '') = 'video')
    ) AS image_count,
    COUNT(p.id) FILTER (
      WHERE NOT (
        COALESCE(p.metadata->>'live_photo_role', '') = 'motion'
        AND EXISTS (
          SELECT 1 FROM api.photos still
          WHERE still.gallery_id = p.gallery_id
            AND still.user_id = p.user_id
            AND still.is_deleted = false
            AND still.metadata->>'live_photo_id' = p.metadata->>'live_photo_id'
            AND still.metadata->>'live_photo_role' = 'still'
            AND lower(regexp_replace(still.original_filename, '[.][^.]*$', ''))
              = lower(regexp_replace(p.original_filename, '[.][^.]*$', ''))
        )
      )
        AND (COALESCE(p.mime_type, '') LIKE 'video/%' OR COALESCE(p.metadata->>'media_type', '') = 'video')
    ) AS video_count
  FROM api.galleries g2
  LEFT JOIN api.photos p
    ON p.gallery_id = g2.id
   AND p.is_deleted = false
  GROUP BY g2.id
) counts
WHERE g.id = counts.id;
