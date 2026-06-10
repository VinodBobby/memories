"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logVisitSchema = exports.uploadPhotoSchema = exports.updateGallerySchema = exports.createGallerySchema = void 0;
const zod_1 = require("zod");
const is_ip_1 = require("is-ip");
exports.createGallerySchema = zod_1.z.object({
    name: zod_1.z.string().min(1).max(255),
    description: zod_1.z.string().max(1000).optional(),
    event_date: zod_1.z.string().datetime().optional(),
});
exports.updateGallerySchema = zod_1.z.object({
    name: zod_1.z.string().min(1).max(255).optional(),
    description: zod_1.z.string().max(1000).optional(),
    event_date: zod_1.z.string().datetime().optional(),
    allow_public_upload: zod_1.z.boolean().optional(),
    allow_downloads: zod_1.z.boolean().optional(),
});
exports.uploadPhotoSchema = zod_1.z.object({
    gallery_id: zod_1.z.string().uuid(),
    filename: zod_1.z.string().min(1),
    file_size: zod_1.z.number().positive(),
    mime_type: zod_1.z.string().regex(/^image\//),
});
exports.logVisitSchema = zod_1.z.object({
    gallery_id: zod_1.z.string().uuid().optional(),
    photo_id: zod_1.z.string().uuid().optional(),
    device_id: zod_1.z.string().min(1),
    ip_address: zod_1.z
        .string()
        .nullish()
        .refine((val) => val == null || (0, is_ip_1.isIP)(val), { message: 'Invalid IP address' }),
    user_agent: zod_1.z.string().optional(),
    referrer: zod_1.z.string().url().optional(),
});
