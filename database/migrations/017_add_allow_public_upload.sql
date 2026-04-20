-- Add allow_public_upload flag to galleries so owners can let anonymous users contribute media.

SET search_path TO api, public;

ALTER TABLE api.galleries
  ADD COLUMN IF NOT EXISTS allow_public_upload BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN api.galleries.allow_public_upload
  IS 'When true, anyone with the gallery link can upload media without signing in.';
