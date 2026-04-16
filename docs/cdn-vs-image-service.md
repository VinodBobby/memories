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

Both URLs point to the same hostname that fronts the image service (often via Cloudflare Tunnel), and Cloudflare caches `/processed/*`:

```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://images.yourdomain.com
NEXT_PUBLIC_CDN_URL=https://images.yourdomain.com
```

**Also valid** (single-host setup):
```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://memories-api.yourdomain.com
NEXT_PUBLIC_CDN_URL=https://memories-api.yourdomain.com
```

**Benefits**:
- Simple configuration
- Single domain to manage
- CDN caching enabled for image serving
- API endpoints still accessible

**How it works**:
- Uploads go to: `https://images.yourdomain.com/api/upload` (no caching)
- Images served from: `https://images.yourdomain.com/processed/...` (with CDN caching)

**Critical requirement**:
- Whatever hostname you set here **must route `/processed/*` and `/api/upload` to the image-service**. If the hostname points to a different backend (e.g., your Next.js app), images will 404.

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
│   Browser   │  (progressive grid, visibility + client fetch queue)
└──────┬──────┘
       │
       ├─── POST /api/upload ────► Image Service URL (API operations)
       │
       └─── GET /processed/... ──► CDN URL (if set) ──► Origin (image service)
                                    │                      │
                                    └── Cached by CDN      └── Concurrency limiter
                                    │                         then fs + sendFile
                                    └── Faster delivery
```

## Layered load protection

1. **Client (Next.js)** — Gallery grids do not mount every thumbnail at once; visible tiles load through a small concurrent fetch queue so one tab does not open unlimited parallel requests to the same host.

2. **CDN (recommended)** — Point `NEXT_PUBLIC_CDN_URL` at a Cloudflare-fronted hostname so repeat and geographic traffic is served from the edge. The image service still sends long-lived `Cache-Control` headers on `/processed/*`.

3. **Origin (image service)** — `GET /processed/*` passes through a concurrency limiter before file I/O. Defaults: 50 concurrent in-flight requests, up to 2000 queued waiters, 10s queue wait timeout. Tune with `MAX_CONCURRENT_IMAGE_REQUESTS` and `MAX_QUEUED_IMAGE_REQUESTS`. `/health` and `/api/upload` are not limited.

### Client implementation (Next.js app)

| Piece | Location | Behavior |
|-------|-----------|----------|
| Fetch queue | [`packages/app/src/lib/image-queue.ts`](../packages/app/src/lib/image-queue.ts) | Singleton queue; at most **6** image loads proceed at once per browser tab; slots released on load/error/timeout. |
| Thumbnail wrapper | [`packages/app/src/components/photos/QueuedImage.tsx`](../packages/app/src/components/photos/QueuedImage.tsx) | IntersectionObserver gates visibility; `src` is set only after a queue slot is granted (no double-fetch of unchanged URLs). |
| Gallery grid | [`packages/app/src/components/photos/PhotoGrid.tsx`](../packages/app/src/components/photos/PhotoGrid.tsx) | Renders photos in batches of **50**; a sentinel triggers loading the next batch on scroll (limits DOM size for huge galleries). |
| Cover picker | [`packages/app/src/components/galleries/CoverPhotoSelector.tsx`](../packages/app/src/components/galleries/CoverPhotoSelector.tsx) | Uses `QueuedImage` for tiles instead of unbounded parallel `<img>` requests. |

### Server implementation (image service)

| Piece | Location | Behavior |
|-------|-----------|----------|
| Concurrency limiter | [`packages/image-service/src/concurrency-limiter.ts`](../packages/image-service/src/concurrency-limiter.ts) | Express middleware; caps active + queued `GET /processed/*` before the existing file handler in [`index.ts`](../packages/image-service/src/index.ts). |

## Verification and warnings

**Next.js production build** — If `NODE_ENV=production` and `NEXT_PUBLIC_CDN_URL` is not set, `next.config.js` prints a warning: image URLs fall back to `NEXT_PUBLIC_IMAGE_SERVICE_URL`, so browsers may hit the origin for every asset.

**Image service runtime** — On the first `/processed/*` request that includes a `Cf-Ray` header, the service logs that Cloudflare traffic was detected. In production, if no `Cf-Ray` appears within 60 seconds of startup, a warning is logged (traffic may be bypassing the CDN).

## Cache Configuration

The image service automatically sets optimal caching headers:

**Cache-Control Headers**:
- `public, max-age=315360000, immutable` (10 years, effectively no expiry)
- Set automatically by the image service for all processed images

**Cache-Busting Strategy**:
- Content-based hashing: Each processed image includes a SHA-256 hash in the filename
- Format: `{uuid}-{filename}-{hash}.webp` (16-character hash)
- When image content changes, hash changes → new filename → automatic cache invalidation
- Enables aggressive caching with automatic cache busting

**Why immutable?**
- Images use content-based hashed filenames
- Filenames change when content changes (automatic cache invalidation)
- Safe to cache indefinitely until content changes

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

## Debugging Intermittent 404s (Multi-Instance Origin)

If some `/processed/*` requests are `200` while others are `404` and the files exist on disk, the common cause is **multiple image-service instances not sharing the same `PROCESSED_DIR` volume** (often due to multiple `cloudflared` connectors or multiple hosts behind one hostname).

The image-service includes an `X-Image-Service-Instance` response header (derived from `INSTANCE_ID` or container `HOSTNAME`) to help confirm this.

Check a failing image without cache:

```bash
curl -I -H 'Cache-Control: no-cache' 'https://your-image-host/processed/<file>.webp'
```

Interpretation:
- If `X-Image-Service-Instance` differs between a `200` and a `404`, requests are hitting **different origins**.
- Fix by using a **single origin** or ensuring **shared persistent storage** for `PROCESSED_DIR` across all instances.


