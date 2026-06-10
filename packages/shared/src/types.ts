export type UserRole = 'user' | 'admin';

export interface User {
  id: string;
  email?: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Gallery {
  id: string;
  user_id: string;
  name: string;
  description?: string;
  event_date?: string;
  allow_public_upload: boolean;
  allow_downloads: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
}

export type MediaType = 'photo' | 'video';

export interface Photo {
  id: string;
  gallery_id: string;
  user_id: string;
  original_filename: string;
  storage_path: string;
  webp_path?: string;
  thumbnail_path?: string;
  width: number;
  height: number;
  file_size: number;
  mime_type: string;
  media_type?: MediaType;
  duration?: number;
  video_path?: string;
  metadata?: Record<string, unknown>;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string;
}

export interface Visit {
  id: string;
  gallery_id?: string;
  photo_id?: string;
  device_id: string;
  ip_address?: string;
  user_agent?: string;
  referrer?: string;
  created_at: string;
}

export interface UploadIntent {
  gallery_id: string;
  filename: string;
  file_size: number;
  mime_type: string;
}

export interface ImageProcessingResult {
  original_path: string;
  webp_path: string;
  thumbnail_path: string;
  width: number;
  height: number;
  file_size: number;
}

export interface VideoProcessingResult {
  original_path: string;
  video_path: string;
  thumbnail_path: string;
  width: number;
  height: number;
  file_size: number;
  duration: number;
}

export interface CDNConfig {
  base_url: string;
  tunnel_url?: string;
  cache_ttl: number;
}
