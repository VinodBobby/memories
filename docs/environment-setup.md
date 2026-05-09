# Environment Variables Setup

This document explains how to configure environment variables for local development and production.

## Environment File Priority

Next.js loads environment variables in the following order (higher priority overrides lower):

1. `.env.local` (highest priority, gitignored)
2. `.env.development` / `.env.production` (environment-specific)
3. `.env` (lowest priority)

## Local Development Setup

### Option 1: Root-level `.env.local` (Recommended)

Create a `.env.local` file in the project root:

```bash
cp .env.local.example .env.local
```

Then edit `.env.local` with your local values:

```env
# Database Configuration
NEXT_PUBLIC_DATABASE_URL=http://localhost:54321
NEXT_PUBLIC_DATABASE_ANON_KEY=your-local-anon-key

# Image Service Configuration
NEXT_PUBLIC_IMAGE_SERVICE_URL=http://localhost:8081

# Image Service Environment Variables
DATABASE_URL=http://localhost:54321
DATABASE_SERVICE_ROLE_KEY=your-local-service-role-key
```

### Option 2: Package-specific `.env.local` files

You can also create package-specific environment files:

**For Next.js app** (`packages/app/.env.local`):
```env
NEXT_PUBLIC_DATABASE_URL=http://localhost:54321
NEXT_PUBLIC_DATABASE_ANON_KEY=your-local-anon-key
NEXT_PUBLIC_IMAGE_SERVICE_URL=http://localhost:8081
```

**For Image Service** (`packages/image-service/.env.local`):
```env
DATABASE_URL=http://localhost:54321
DATABASE_SERVICE_ROLE_KEY=your-local-service-role-key
PORT=3001
NODE_ENV=development
```

## Production Setup

For production deployments (Vercel, etc.), set environment variables in your deployment platform's dashboard:

- `NEXT_PUBLIC_DATABASE_URL`
- `NEXT_PUBLIC_DATABASE_ANON_KEY`
- `NEXT_PUBLIC_IMAGE_SERVICE_URL`
- `NEXT_PUBLIC_CDN_URL` (strongly recommended in production so image reads can be cached at the CDN)
- `DATABASE_URL` (for image service)
- `DATABASE_SERVICE_ROLE_KEY` (for image service)

## Environment Variables Reference

### Next.js App Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `NEXT_PUBLIC_DATABASE_URL` | Database connection URL | Yes |
| `NEXT_PUBLIC_DATABASE_ANON_KEY` | Database anonymous key | Yes |
| `NEXT_PUBLIC_IMAGE_SERVICE_URL` | Image service URL | Yes |
| `NEXT_PUBLIC_CDN_URL` | CDN-facing hostname for `GET /processed/*` in the browser | No (omit in local dev; set in production for edge caching) |

### Image Service Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `DATABASE_URL` | Database connection URL | Yes |
| `DATABASE_SERVICE_ROLE_KEY` | Database service role key | Yes |
| `PORT` | Service port | No (default: 8081) |
| `NODE_ENV` | Node environment | No (default: development) |
| `MAX_CONCURRENT_IMAGE_REQUESTS` | Max concurrent `GET /processed/*` handlers | No (Docker default: 100) |
| `MAX_QUEUED_IMAGE_REQUESTS` | Max requests waiting for a slot when at capacity | No (Docker default: 1000) |
| `MAX_CONCURRENT_IMAGE_PROCESSING` | Max simultaneous image upload processing jobs | No (Docker default: 3) |
| `MAX_CONCURRENT_VIDEO_PROCESSING` | Max simultaneous video transcode jobs | No (Docker default: 1) |
| `MAX_CONCURRENT_VIDEO_STREAMS` | Max concurrent non-thumbnail video streams | No (Docker default: 12) |
| `MAX_QUEUED_VIDEO_STREAMS` | Max video streams waiting for a slot | No (Docker default: 200) |
| `UV_THREADPOOL_SIZE` | Node/libuv worker pool size | No (Docker default: 8) |
| `VIPS_CONCURRENCY` | libvips worker concurrency used by Sharp | No (Docker default: 3) |
| `NODE_OPTIONS` | Node memory and diagnostic report options | No |
| `IMAGE_SERVICE_MEM_LIMIT` | Docker memory limit for image-service | No (default: 12g) |
| `IMAGE_SERVICE_MEM_RESERVATION` | Docker memory reservation for image-service | No (default: 8g) |
| `IMAGE_SERVICE_CPUS` | Docker CPU limit for image-service | No (default: 3.5) |
| `UPLOAD_DIR` | Upload directory path (container path) | No (default: /app/uploads) |
| `PROCESSED_DIR` | Processed images directory (container path) | No (default: /app/processed) |
| `VIDEO_DIR` | Video directory path (container path) | No (default: /app/videos) |
| `UPLOAD_VOLUME` | Host path for uploads (external drive) | No (default: ./packages/image-service/uploads) |
| `PROCESSED_VOLUME` | Host path for processed images (external drive) | No (default: ./packages/image-service/processed) |
| `VIDEO_VOLUME` | Host path for videos (external drive) | No (default: ./packages/image-service/videos) |
| `REPORTS_VOLUME` | Host path for Node diagnostic reports | No (default: ./reports) |

See [CDN vs image service](./cdn-vs-image-service.md) for how these interact with Cloudflare and the Next.js app.

## Docker Compose

When using Docker Compose, environment variables can be set in:

1. `.env.local` file (gitignored)
2. `docker-compose.yml` environment section
3. Docker Compose override file (`.docker-compose.override.yml` - gitignored)

### External Storage Configuration

For configuring external drives or network storage for image files, see:
- **[Docker External Storage Guide](./docker-external-storage.md)** - Complete guide for setting up external storage

## Security Notes

- Never commit `.env.local` files to git
- Use `.env.example` files as templates
- Use service role keys only in server-side code
- Never expose service role keys in client-side code (don't use `NEXT_PUBLIC_` prefix)

## Troubleshooting

### Variables not loading

1. Check file name: `.env.local` (not `.env.local.example`)
2. Restart the dev server after creating/modifying `.env.local`
3. Ensure variables are in the correct location (root or package directory)
4. For Next.js: Variables prefixed with `NEXT_PUBLIC_` are exposed to the browser

### Docker not picking up variables

1. Check `docker-compose.yml` environment section
2. Ensure variables are set in `.env.local` or passed via command line
3. Restart containers after changing environment variables
