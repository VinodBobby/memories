# Cloudflare Tunnel & CDN Setup

This document describes how to set up Cloudflare Tunnel to expose the on-prem image service and configure CDN caching.

## Prerequisites

- Cloudflare account
- `cloudflared` installed on your server
- Domain managed by Cloudflare

## Setup Steps

### 1. Install Cloudflared

```bash
# macOS
brew install cloudflared

# Debian or Ubuntu Linux (downloads the latest release for this CPU architecture)
curl -fL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$(dpkg --print-architecture).deb" -o cloudflared.deb
sudo dpkg -i cloudflared.deb
rm cloudflared.deb

# Confirm the installed version
cloudflared --version
```

To update an existing installation, use `brew upgrade cloudflared` on macOS or rerun the Linux commands above. The download URL follows Cloudflare's latest release, so it does not require a version number to be updated here.

### 2. Authenticate Cloudflared

```bash
cloudflared tunnel login
```

### 3. Create a Tunnel

```bash
cloudflared tunnel create memories-image-service
```

### 4. Configure the Tunnel

Create `~/.cloudflared/config.yml`:

```yaml
tunnel: <tunnel-id>
credentials-file: /path/to/credentials.json

ingress:
  # Hostname that will serve the image service (can be a dedicated subdomain or your chosen API hostname)
  - hostname: images.yourdomain.com
    service: http://localhost:8081
  - service: http_status:404
```

### 5. Run the Tunnel

```bash
cloudflared tunnel run memories-image-service
```

Or run as a service:

```bash
sudo cloudflared service install
sudo systemctl start cloudflared
```

### 6. Configure DNS

In Cloudflare dashboard:
1. Go to DNS settings
2. Add CNAME record: `images` → `<tunnel-id>.cfargotunnel.com`

### 7. Configure CDN Caching

The image service automatically sets `Cache-Control: public, max-age=315360000, immutable` headers for processed images. Cloudflare will respect these headers and cache images indefinitely.

**Optional: Cloudflare Page Rules / Cache Rules** (for additional control):
1. Go to Rules → Page Rules
2. Create rule for `images.yourdomain.com/processed/*`
3. Settings:
   - Cache Level: Cache Everything
   - Edge Cache TTL: Respect Existing Headers (or set to a month/year)
   - Browser Cache TTL: Respect Existing Headers

## Storage Architecture

### Where Files Are Stored

**Source Files (Permanent Storage):**
- **Location**: Server filesystem in `PROCESSED_DIR`
- **Default Path**: `./packages/image-service/processed/` (or configured via `PROCESSED_VOLUME`)
- **Purpose**: Permanent storage of all processed images (WebP, thumbnails)
- **Persistence**: Files remain on disk until manually deleted
- **Access**: Served directly by the image service when requested

**CDN Cache (Temporary Copies):**
- **Location**: Cloudflare's edge servers worldwide
- **Purpose**: Cached copies of images for faster delivery
- **Persistence**: Cached based on `Cache-Control` headers (10 years with `immutable`)
- **Access**: Served from nearest edge location to user
- **Invalidation**: Automatic when filename changes (content hash), or manual via purge API

### How It Works

```
┌─────────────────┐
│  User Browser   │
└────────┬────────┘
         │
         │ 1. Request: GET /processed/abc123-image-hash.webp
         ▼
┌─────────────────────────────────────┐
│  Cloudflare CDN (Edge Servers)      │
│  ┌───────────────────────────────┐  │
│  │ Cache Check:                 │  │
│  │ - File cached? → Serve from  │  │
│  │   edge (fast)                │  │
│  │ - Not cached? → Fetch from   │  │
│  │   origin (slower)            │  │
│  └───────────────────────────────┘  │
└────────┬────────────────────────────┘
         │
         │ 2. Cache Miss: Forward to origin
         ▼
┌─────────────────────────────────────┐
│  Cloudflare Tunnel                  │
│  (cloudflared)                      │
└────────┬────────────────────────────┘
         │
         │ 3. Tunnel to origin server
         ▼
┌─────────────────────────────────────┐
│  Image Service (Origin Server)     │
│  ┌───────────────────────────────┐ │
│  │ Read from filesystem:         │ │
│  │ PROCESSED_DIR/abc123-...webp  │ │
│  │                               │ │
│  │ Set headers:                  │ │
│  │ Cache-Control: immutable      │ │
│  └───────────────────────────────┘ │
└────────┬────────────────────────────┘
         │
         │ 4. Response with file + headers
         ▼
┌─────────────────────────────────────┐
│  Cloudflare CDN                     │
│  - Store in edge cache              │
│  - Serve to user                    │
└─────────────────────────────────────┘
```

### Key Points

1. **Source files** are always on your server's filesystem (permanent storage)
2. **CDN cache** is on Cloudflare's edge servers (temporary copies for performance)
3. **Cache headers** tell Cloudflare how long to keep cached copies
4. **Content hashing** in filenames ensures cache invalidation when content changes
5. **Manual purge** can force cache invalidation even if content hasn't changed

### Storage Locations Summary

| Storage Type | Location | Purpose | Persistence |
|-------------|----------|---------|-------------|
| **Source Files** | Server filesystem (`PROCESSED_DIR`) | Permanent storage | Until deleted |
| **CDN Cache** | Cloudflare edge servers | Fast delivery | Based on headers (10 years) |
| **Browser Cache** | User's browser | Local caching | Based on headers (10 years) |

### 8. Environment Variables

Set in your Next.js app:

```env
# Image Service URL - for API calls (uploads, health checks)
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://images.yourdomain.com

# CDN URL - for serving processed images with caching (optional)
NEXT_PUBLIC_CDN_URL=https://images.yourdomain.com
```

**Note**: These can be the same URL, but serve different purposes:
- **IMAGE_SERVICE_URL**: Used for API operations (POST `/api/upload`, health checks)
- **CDN_URL**: Used for serving static images (WebP, thumbnails) with CDN caching enabled

If `CDN_URL` is not set, the app falls back to `IMAGE_SERVICE_URL` for serving images.

### Origin protection (image service)

Even when Cloudflare is in front, cache misses and first-time fetches still hit your image service. The Express app applies a **concurrency limiter** to `GET /processed/*` only (not `/health` or `/api/upload`). Defaults: 32 concurrent file serves, up to 128 queued waiters, 10s wait timeout before `503` with `Retry-After`. Override with `MAX_CONCURRENT_IMAGE_REQUESTS` and `MAX_QUEUED_IMAGE_REQUESTS` on the image service container.

In production, the service logs once when it sees a `Cf-Ray` header (Cloudflare). If none appears shortly after startup, check that browser image URLs use a hostname that routes through Cloudflare.

## Single-Host Setup (Image Service Hosted at “API Hostname”)

If your image service is hosted at a hostname like `memories-api.yourdomain.com` (and Cloudflare is caching `/processed/*` on that same hostname), set both variables to that hostname:

```env
NEXT_PUBLIC_IMAGE_SERVICE_URL=https://memories-api.yourdomain.com
NEXT_PUBLIC_CDN_URL=https://memories-api.yourdomain.com
```

**Critical requirement**: the hostname must route:
- `GET /processed/*` → image-service (port `8081`)
- `POST /api/upload` → image-service (port `8081`)

## Intermittent 404s: Multiple Connectors / Multiple Origins

If some processed images return `200` but others return `404` (and the files exist on disk), the common cause is **multiple image-service instances behind one hostname without shared storage**.

To diagnose, the image-service returns `X-Image-Service-Instance` (derived from `INSTANCE_ID` or container `HOSTNAME`).

Check a missing image without cache:

```bash
curl -I -H 'Cache-Control: no-cache' 'https://your-image-host/processed/<file>.webp'
```

Interpretation:
- Different `X-Image-Service-Instance` between a `200` and `404` indicates requests are hitting different origins.
- Fix by running a **single origin** or ensuring `PROCESSED_DIR` is on **shared persistent storage** for all instances.

## Cache-Busting Strategy

Images use content-based hashing in filenames for automatic cache invalidation:
- Original: `{uuid}-{filename}.{ext}`
- WebP: `{uuid}-{filename}-{hash}.webp` (16-char SHA-256 hash)
- Thumbnail: `{uuid}-{filename}-thumb-{hash}.webp` (16-char SHA-256 hash)

**How it works:**
1. Each processed image (WebP and thumbnail) gets a content-based hash computed from the file content
2. The hash is embedded in the filename (e.g., `abc123-def456-7890abcdef123456.webp`)
3. When image content changes, the hash changes, resulting in a new filename
4. New filenames automatically bypass cached versions
5. Combined with `immutable` cache headers, this enables aggressive caching with automatic invalidation

**Benefits:**
- No expiry caching: Images cached indefinitely until content changes
- Automatic cache busting: Content changes trigger new filenames
- Manual cache purging available: API endpoint for forced cache invalidation
- Cloudflare-friendly: Works seamlessly with Cloudflare's CDN

## Manual Cache Purging

The image service provides a manual cache purge endpoint for cases where you need to force cache invalidation.

### Setup

**1. Set API Key** (required for authentication):
```env
CACHE_PURGE_API_KEY=your-secure-random-key-here
```

**2. Optional: Cloudflare API Integration** (for direct Cloudflare cache purging):
```env
CLOUDFLARE_ZONE_ID=your-zone-id
CLOUDFLARE_API_TOKEN=your-api-token
NEXT_PUBLIC_CDN_URL=https://images.yourdomain.com
```

To get your Cloudflare Zone ID:
1. Go to Cloudflare Dashboard → Select your domain
2. Zone ID is shown in the right sidebar

To create an API Token:
1. Go to Cloudflare Dashboard → My Profile → API Tokens
2. Create token with permissions: `Zone.Cache Purge` → `Purge`
3. Copy the token

### API Endpoint

**POST** `/api/cache/purge`

**Authentication:**
- Header: `X-API-Key: your-api-key`
- Or in body: `{ "apiKey": "your-api-key", ... }`

**Request Body:**

Purge specific files:
```json
{
  "paths": [
    "abc123-filename-hash.webp",
    "def456-photo-thumb-hash.webp"
  ]
}
```

Purge all processed images:
```json
{
  "purgeAll": true
}
```

**Response:**
```json
{
  "success": true,
  "purged": 2,
  "method": "cloudflare-api",
  "results": [
    {
      "path": "https://images.yourdomain.com/processed/abc123-filename-hash.webp",
      "purged": true,
      "method": "cloudflare-api"
    }
  ]
}
```

### Usage Examples

**cURL:**
```bash
# Purge specific files
curl -X POST https://images.yourdomain.com/api/cache/purge \
  -H "X-API-Key: your-api-key" \
  -H "Content-Type: application/json" \
  -d '{
    "paths": ["abc123-filename-hash.webp"]
  }'

# Purge all processed images
curl -X POST https://images.yourdomain.com/api/cache/purge \
  -H "X-API-Key: your-api-key" \
  -H "Content-Type: application/json" \
  -d '{"purgeAll": true}'
```

**JavaScript/TypeScript:**
```typescript
const purgeCache = async (paths: string[]) => {
  const response = await fetch('https://images.yourdomain.com/api/cache/purge', {
    method: 'POST',
    headers: {
      'X-API-Key': process.env.CACHE_PURGE_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ paths }),
  });
  return response.json();
};
```

### Purge Methods

**1. Cloudflare API** (if configured):
- Directly purges Cloudflare's CDN cache
- Fastest and most effective
- Requires `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_API_TOKEN`

**2. File Touch** (fallback):
- Updates file modification times
- Invalidates ETag-based caches
- Works without Cloudflare API
- Less effective for CDN caches

### Security

- Always use a strong, random API key
- Store the key securely (environment variables, secrets manager)
- Never commit the key to version control
- Consider IP whitelisting if exposing the endpoint publicly
