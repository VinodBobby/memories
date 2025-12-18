import { z } from 'zod';

export const createGallerySchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  event_date: z.string().datetime().optional(),
});

export const updateGallerySchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
  event_date: z.string().datetime().optional(),
});

export const uploadPhotoSchema = z.object({
  gallery_id: z.string().uuid(),
  filename: z.string().min(1),
  file_size: z.number().positive(),
  mime_type: z.string().regex(/^image\//),
});

export const logVisitSchema = z.object({
  gallery_id: z.string().uuid().optional(),
  photo_id: z.string().uuid().optional(),
  device_id: z.string().min(1),
  ip_address: z.string().regex(/^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$|^([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$/).optional(),
  user_agent: z.string().optional(),
  referrer: z.string().url().optional(),
});






