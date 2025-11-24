# CDN URL vs Image Service URL

## Overview

The application uses two separate URLs that can point to the same domain but serve different purposes:

1. **`NEXT_PUBLIC_IMAGE_SERVICE_URL`** - Direct API endpoint
2. **`NEXT_PUBLIC_CDN_URL`** - CDN-optimized image delivery (optional)

## Why They're Different

### Image Service URL (`NEXT_PUBLIC_IMAGE_SERVICE_URL`)

**Purpose**: Direct connection to the Express image service for API operations

**Used for**:
- **Uploading images**: POST requests to `/api/upload`
- **Health checks**: GET requests to `/health`
- **Fallback image serving**: When CDN URL is not configured

**Characteristics**:
- Direct connection to your Express server
- No caching (or minimal caching)
- Handles dynamic operations (uploads, processing)
- Can be behind Cloudflare Tunnel for HTTPS

**Example**:
```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://images.yourdomain.com
```

### CDN URL (`NEXT_PUBLIC_CDN_URL`)

**Purpose**: Optimized delivery of processed images with aggressive caching

**Used for**:
- **Serving processed images**: WebP files, thumbnails
- **Read-only operations**: No uploads or API calls
- **Performance optimization**: CDN caching reduces load on image service

**Characteristics**:
- Read-only (serves static files)
- Aggressive caching (long TTL, immutable)
- Faster delivery to end users
- Reduced load on image service
- Optional - falls back to Image Service URL if not set

**Example**:
```env
NEXT_PUBLIC_CDN_URL=https://images.yourdomain.com
```

## How They Work Together

### Image Serving Logic

```typescript
// From PhotoGrid.tsx
const getImageUrl = (photo: Photo) => {
  // Priority 1: Use CDN if configured
  if (cdnUrl && photo.webp_path) {
    return `${cdnUrl}/processed/${photo.webp_path}`;
  }
  
  // Priority 2: Fallback to Image Service
  if (photo.webp_path) {
    return `${imageServiceUrl}/processed/${photo.webp_path}`;
  }
  
  // Priority 3: Original file via Image Service
  return `${imageServiceUrl}/processed/${photo.storage_path}`;
};
```

### Upload Logic

```typescript
// From UploadPhotoButton.tsx
// Always uses Image Service URL for API calls
const response = await fetch(`${imageServiceUrl}/api/upload`, {
  method: 'POST',
  body: formData,
});
```

## Configuration Scenarios

### Scenario 1: Same Domain (Recommended)

Both URLs point to the same Cloudflare Tunnel endpoint:

```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://images.yourdomain.com
NEXT_PUBLIC_CDN_URL=https://images.yourdomain.com
```

**Benefits**:
- Simple configuration
- Single domain to manage
- CDN caching enabled for image serving
- API endpoints still accessible

**How it works**:
- Uploads go to: `https://images.yourdomain.com/api/upload` (no caching)
- Images served from: `https://images.yourdomain.com/processed/...` (with CDN caching)

### Scenario 2: Separate CDN Domain

CDN URL points to a dedicated CDN endpoint:

```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://images.yourdomain.com
NEXT_PUBLIC_CDN_URL=https://cdn.yourdomain.com
```

**Benefits**:
- Dedicated CDN infrastructure
- Better performance for global users
- Can use different CDN providers

**Use case**: When using a separate CDN service (Cloudflare CDN, AWS CloudFront, etc.)

### Scenario 3: No CDN (Development)

Only Image Service URL configured:

```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=http://localhost:8081
# NEXT_PUBLIC_CDN_URL not set
```

**Behavior**:
- All images served directly from image service
- No CDN caching
- Suitable for development

## Architecture Diagram

```
┌─────────────┐
│   Browser   │
└──────┬──────┘
       │
       ├─── POST /api/upload ────► Image Service URL (API operations)
       │
       └─── GET /processed/... ──► CDN URL (if set) ──► Image Service
                                    │
                                    └───► Cached by CDN
                                    │
                                    └───► Faster delivery
```

## Cache Configuration

When using CDN URL, configure caching headers:

**Cloudflare**:
- Cache-Control: `public, max-age=31538080, immutable`
- Cache everything: `images.yourdomain.com/processed/*`

**Why immutable?**
- Images use UUID-based filenames
- Filenames change on upload (automatic cache invalidation)
- Safe to cache forever

## Best Practices

1. **Production**: Set both URLs (can be same domain)
   - Enables CDN caching for images
   - Keeps API endpoints accessible

2. **Development**: Only set Image Service URL
   - Simpler setup
   - No CDN needed locally

3. **Same Domain**: Use same URL for both (recommended)
   - Easier to manage
   - Cloudflare handles caching automatically

4. **Separate CDN**: Use different URLs if you have dedicated CDN
   - Better for high-traffic scenarios
   - More complex setup

## Summary

| Aspect | Image Service URL | CDN URL |
|--------|------------------|---------|
| **Purpose** | API operations | Image delivery |
| **Operations** | POST, GET (API) | GET (static files) |
| **Caching** | Minimal/None | Aggressive |
| **Required** | Yes | No (optional) |
| **Fallback** | N/A | Falls back to Image Service URL |

**Key Takeaway**: They can be the same URL, but serve different purposes. The CDN URL is specifically for optimized image delivery with caching, while the Image Service URL handles all API operations.


