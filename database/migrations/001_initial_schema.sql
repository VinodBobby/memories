-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Ensure api schema exists and set as default for this migration
CREATE SCHEMA IF NOT EXISTS api;
SET search_path TO api, public;

-- Users table (managed by auth service, but we reference it)
-- The auth.users table should be created by your auth provider

-- Galleries table
CREATE TABLE galleries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  event_date TIMESTAMPTZ,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- Photos table
CREATE TABLE photos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gallery_id UUID NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  original_filename VARCHAR(255) NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  webp_path VARCHAR(500),
  thumbnail_path VARCHAR(500),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  file_size BIGINT NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  metadata JSONB,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- Visits table for analytics
CREATE TABLE visits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  gallery_id UUID REFERENCES galleries(id) ON DELETE SET NULL,
  photo_id UUID REFERENCES photos(id) ON DELETE SET NULL,
  device_id VARCHAR(255) NOT NULL,
  ip_address INET,
  user_agent TEXT,
  referrer TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_galleries_user_id ON galleries(user_id);
CREATE INDEX idx_galleries_is_deleted ON galleries(is_deleted);
CREATE INDEX idx_galleries_created_at ON galleries(created_at DESC);

CREATE INDEX idx_photos_gallery_id ON photos(gallery_id);
CREATE INDEX idx_photos_user_id ON photos(user_id);
CREATE INDEX idx_photos_is_deleted ON photos(is_deleted);
CREATE INDEX idx_photos_created_at ON photos(created_at DESC);

CREATE INDEX idx_visits_gallery_id ON visits(gallery_id);
CREATE INDEX idx_visits_photo_id ON visits(photo_id);
CREATE INDEX idx_visits_device_id ON visits(device_id);
CREATE INDEX idx_visits_created_at ON visits(created_at DESC);

-- Updated_at trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Triggers for updated_at
CREATE TRIGGER update_galleries_updated_at
  BEFORE UPDATE ON galleries
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_photos_updated_at
  BEFORE UPDATE ON photos
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Row Level Security (RLS) Policies

-- Enable RLS
ALTER TABLE galleries ENABLE ROW LEVEL SECURITY;
ALTER TABLE photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE visits ENABLE ROW LEVEL SECURITY;

-- Galleries policies
CREATE POLICY "Users can view their own galleries"
  ON galleries FOR SELECT
  USING (auth.uid() = user_id AND is_deleted = false);

CREATE POLICY "Users can create their own galleries"
  ON galleries FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own galleries"
  ON galleries FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own galleries (soft delete)"
  ON galleries FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Photos policies
CREATE POLICY "Users can view photos in their galleries"
  ON photos FOR SELECT
  USING (
    auth.uid() = user_id 
    AND is_deleted = false
    AND gallery_id IN (
      SELECT id FROM galleries WHERE user_id = auth.uid() AND is_deleted = false
    )
  );

CREATE POLICY "Users can create photos in their galleries"
  ON photos FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND gallery_id IN (
      SELECT id FROM galleries WHERE user_id = auth.uid() AND is_deleted = false
    )
  );

CREATE POLICY "Users can update their own photos"
  ON photos FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own photos (soft delete)"
  ON photos FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Visits policies (public read for analytics, authenticated write)
CREATE POLICY "Anyone can view visits"
  ON visits FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can create visits"
  ON visits FOR INSERT
  WITH CHECK (true);

