import { z } from 'zod';
import { isIP } from 'is-ip';

export const createGallerySchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  event_date: z.string().datetime().optional(),
});

export const updateGallerySchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional(),
  event_date: z.string().datetime().optional(),
  allow_public_upload: z.boolean().optional(),
  allow_downloads: z.boolean().optional(),
});

export const uploadPhotoSchema = z.object({
  gallery_id: z.string().uuid(),
  filename: z.string().min(1),
  file_size: z.number().positive(),
  mime_type: z.string().regex(/^(image|video)\//),
});

export const logVisitSchema = z.object({
  gallery_id: z.string().uuid().optional(),
  photo_id: z.string().uuid().optional(),
  device_id: z.string().min(1),
  ip_address: z
    .string()
    .nullish()
    .refine((val) => val == null || isIP(val), { message: 'Invalid IP address' }),
  user_agent: z.string().optional(),
  referrer: z.string().url().optional(),
});





