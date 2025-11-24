-- Ensure the api schema exists
CREATE SCHEMA IF NOT EXISTS api;

-- Move tables if they still exist in public
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'galleries'
  ) THEN
    ALTER TABLE public.galleries SET SCHEMA api;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'photos'
  ) THEN
    ALTER TABLE public.photos SET SCHEMA api;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'visits'
  ) THEN
    ALTER TABLE public.visits SET SCHEMA api;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'users'
  ) THEN
    ALTER TABLE public.users SET SCHEMA api;
  END IF;
END;
$$;

-- Move helper function if needed
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname = 'update_updated_at_column'
      AND pg_catalog.pg_get_functiondef(oid) LIKE '%public%'
  ) THEN
    ALTER FUNCTION public.update_updated_at_column()
    SET SCHEMA api;
  END IF;
END;
$$;

-- Set default search path so future migrations create objects in api
-- Use dynamic SQL because ALTER DATABASE expects a literal database identifier
DO
$$
DECLARE
  dbname text := current_database();
BEGIN
  EXECUTE format('ALTER DATABASE %I SET search_path = %L', dbname, 'api, public');
END;
$$;


