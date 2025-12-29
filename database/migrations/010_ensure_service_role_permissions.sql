-- Ensure service_role has all necessary permissions for image-service
-- 
-- Image-service operations:
-- 1. Health check: SELECT from galleries table
-- 2. Photo upload: INSERT into photos table, then SELECT to return the record
--
-- Note: In Supabase, service_role automatically bypasses RLS, but explicit
-- GRANT statements ensure table-level permissions are set correctly.
-- This migration ensures compatibility and makes permissions explicit.

SET search_path TO api, public;

-- Galleries: SELECT for health checks
GRANT SELECT ON api.galleries TO service_role;

-- Photos: SELECT (for reading back inserted records after INSERT)
-- INSERT already granted in migration 009_add_service_role_photo_insert_policy.sql
GRANT SELECT ON api.photos TO service_role;

