-- Ensure api schema and search path
CREATE SCHEMA IF NOT EXISTS api;
SET search_path TO api, public;

-- Users table (extends auth.users with application-specific data)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create index for faster lookups
CREATE INDEX idx_users_role ON users(role);

-- Add updated_at trigger
CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Enable RLS
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- RLS Policies for users
-- Users can view their own record
CREATE POLICY "Users can view their own record"
  ON users FOR SELECT
  USING (auth.uid() = id);

-- Admins can view all users
CREATE POLICY "Admins can view all users"
  ON users FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

-- Allow users to create their own record with 'user' role (for registration)
-- This allows the webhook/system to create default user records
CREATE POLICY "Users can create their own record"
  ON users FOR INSERT
  WITH CHECK (
    auth.uid() = id AND role = 'user'
  );

-- Admins can create any user record
CREATE POLICY "Admins can create any user record"
  ON users FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

-- Only admins can update user records
CREATE POLICY "Admins can update user records"
  ON users FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
  );

-- Function to automatically create user record when a new user is created
-- This function can be called from a webhook or database trigger
CREATE OR REPLACE FUNCTION create_default_user(user_id_param UUID)
RETURNS VOID AS $$
BEGIN
  INSERT INTO users (id, role)
  VALUES (user_id_param, 'user')
  ON CONFLICT (id) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE ON users TO authenticated;
GRANT SELECT ON users TO anon;
GRANT EXECUTE ON FUNCTION create_default_user(UUID) TO authenticated;

-- IMPORTANT: Automatic role assignment setup
-- 
-- Option 1: Database Trigger (if you have access to create triggers on auth.users)
-- Note: Supabase may restrict triggers on auth.users. Check your provider's documentation.
-- 
-- CREATE TRIGGER on_auth_user_created
--   AFTER INSERT ON auth.users
--   FOR EACH ROW
--   EXECUTE FUNCTION create_default_user();
--
-- Option 2: Webhook (Recommended for Supabase)
-- 1. Set up a webhook in your auth provider dashboard
-- 2. Configure it to call: POST /api/auth/webhook
-- 3. The webhook handler will call create_default_user() function
--
-- Option 3: Manual assignment
-- After user registration, manually insert:
-- INSERT INTO users (id, role) VALUES ('USER_ID', 'user');

