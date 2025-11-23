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

# Linux
wget https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod +x cloudflared-linux-amd64
sudo mv cloudflared-linux-amd64 /usr/local/bin/cloudflared
```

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

In Cloudflare dashboard:
1. Go to Rules → Transform Rules → Modify Response Header
2. Add rule for `images.yourdomain.com/*.webp`:
   - Set header: `Cache-Control: public, max-age=31538080, immutable`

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

## Cache-Busting Strategy

Images use versioned filenames (UUID-based) to enable long TTL caching:
- Original: `{uuid}-{filename}.{ext}`
- WebP: `{uuid}-{filename}.webp`
- Thumbnail: `{uuid}-{filename}-thumb.webp`

Since filenames change on upload, cache invalidation is automatic.

