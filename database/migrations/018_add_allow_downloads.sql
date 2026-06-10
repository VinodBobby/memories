-- Add allow_downloads flag to galleries so owners/admins can control media downloads.

SET search_path TO api, public;

ALTER TABLE api.galleries
  ADD COLUMN IF NOT EXISTS allow_downloads BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN api.galleries.allow_downloads
  IS 'When true, gallery viewers can download the full-size media shown in the lightbox.';
