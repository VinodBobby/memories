-- Ensure insert_photo function has correct owner and permissions
-- Sometimes SECURITY DEFINER functions need the owner to have proper permissions

SET search_path TO api, public;

-- Check current function owner
SELECT 
  proname as function_name,
  pg_get_userbyid(proowner) as owner,
  prosecdef as security_definer
FROM pg_proc
WHERE proname = 'insert_photo' 
  AND pronamespace::regnamespace::text = 'api';

-- Ensure the function owner (usually postgres) has INSERT permission
-- This is required for SECURITY DEFINER functions to work
GRANT INSERT ON api.photos TO postgres;

-- Re-grant execute to ensure permissions are correct
GRANT EXECUTE ON FUNCTION api.insert_photo(
  UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER, BIGINT, VARCHAR, JSONB
) TO service_role;

GRANT EXECUTE ON FUNCTION api.insert_photo(
  UUID, UUID, VARCHAR, VARCHAR, VARCHAR, VARCHAR, INTEGER, INTEGER, BIGINT, VARCHAR, JSONB
) TO authenticated;

-- Verify the function is accessible
SELECT 
  routine_schema,
  routine_name,
  security_type
FROM information_schema.routines
WHERE routine_schema = 'api'
  AND routine_name = 'insert_photo';

