# Memories - Photo Gallery Platform

A complete photo gallery platform built with Next.js 16, PostgreSQL, and on-prem image processing.

## Architecture

```
Users → Next.js (Vercel) → PostgreSQL
 ↑
 CDN (Cloudflare) — optional; see NEXT_PUBLIC_CDN_URL
 ↑
 Cloudflare Tunnel (or direct ingress)
 ↑
 On-Prem Image Service (Local or Docker)
```

### Image delivery and load protection

Large galleries can trigger thousands of `GET /processed/*` requests. The stack uses several layers so the image service stays responsive:

| Layer | Where | What it does |
|-------|--------|----------------|
| **Browser** | Next.js (`image-queue.ts`, `QueuedImage`, `PhotoGrid`) | Batches of 50 grid items; intersection-based load; **6** concurrent image fetches per tab via the shared queue before `src` is set. |
| **CDN** | Cloudflare (recommended) | Caches processed assets at the edge using `Cache-Control` from the image service. Set `NEXT_PUBLIC_CDN_URL` to your CDN-facing hostname so reads do not all hit origin. |
| **Origin** | Image service Express app | `GET /processed/*` is limited by a concurrency queue (defaults: 50 in-flight, up to 2000 waiting, 10s wait timeout). `/health` and `/api/upload` are not throttled. |

Production checks:

- **Next.js build**: If `NODE_ENV=production` and `NEXT_PUBLIC_CDN_URL` is unset, the build logs a warning (images fall back to `NEXT_PUBLIC_IMAGE_SERVICE_URL`).
- **Image service**: In production, if no `Cf-Ray` header appears within 60s of startup, a warning is logged (traffic may not be going through Cloudflare).

See [CDN vs image service](docs/cdn-vs-image-service.md) and [Cloudflare setup](docs/cloudflare-setup.md).

## Features

- **User Authentication**: Database-backed auth with protected routes
- **Galleries**: Create, edit, and manage photo galleries
- **Photo Upload**: Upload images with automatic WebP conversion and thumbnail generation
- **Image Processing**: On-prem image processing service (runs locally or in Docker)
- **CDN integration**: Optional `NEXT_PUBLIC_CDN_URL` for edge-cached reads; cache-busting via hashed filenames
- **Load protection**: Client-side fetch queue and progressive gallery rendering; server-side concurrency limits on `/processed/*`
- **Analytics**: Visit tracking with device ID
- **Soft Deletes**: Support for soft-deleting galleries and photos

## Tech Stack

- **Frontend**: Next.js 16 (App Router), React 19.2, TypeScript
- **Backend**: PostgreSQL with Auth (vendor-agnostic)
- **Image Service**: Node.js, Express, Sharp (runs locally or in Docker)
- **CDN**: Cloudflare Tunnel + CDN
- **Monorepo**: pnpm workspaces

## Getting Started

### Prerequisites

- Node.js 26+ (Node.js 26 LTS recommended) ([Download](https://nodejs.org/))
- pnpm 11+ (Installation instructions below)
- PostgreSQL database (or compatible service like Supabase)
- **Optional**: Docker & Docker Compose (only if you prefer running image service in Docker)

### Installing pnpm

If you don't have pnpm installed, choose one of these methods:

**Option 1: Using npm (Recommended)**
```bash
npm install -g pnpm
```

**Option 2: Using Homebrew (macOS)**
```bash
brew install pnpm
```

**Option 3: Using Corepack (Node.js 16.13+)**
```bash
corepack enable
corepack prepare pnpm@latest --activate
```

**Verify installation:**
```bash
pnpm --version
```

You should see a version number (8.0.0 or higher).

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/memories.git
cd memories
```

2. Install dependencies:
```bash
pnpm install
```

3. Set up environment variables:
```bash
# Copy the local development template
cp .env.local.example .env.local

# Edit .env.local with your database credentials
# Required variables:
# - NEXT_PUBLIC_DATABASE_URL
# - NEXT_PUBLIC_DATABASE_ANON_KEY
# - DATABASE_URL (for image service)
# - DATABASE_SERVICE_ROLE_KEY (for image service)
```

**Note**: All `.env.local` files are gitignored. See [Environment Setup Guide](docs/environment-setup.md) for detailed configuration options.

4. Run database migrations:
```bash
# Apply the migration in your database dashboard or via CLI
# File: database/migrations/001_initial_schema.sql
```

## Running Locally

### Option 1: Run Everything Locally (No Docker Required)

This is the simplest setup and requires no Docker installation.

**Option A: Run in Separate Terminals (Recommended for Development)**

**Terminal 1: Start Image Service**
```bash
# From project root
pnpm image-service:dev

# Or use the full command
pnpm --filter image-service dev
```

**Terminal 2: Start Next.js App**
```bash
# From project root
pnpm dev
```

**Option B: Run Both Services in One Command**

```bash
# Start both services in parallel (single terminal)
pnpm dev:all
```

**Note**: Using separate terminals (Option A) is recommended as it provides better log visibility and easier debugging.

The application will be available at:
- **Next.js App**: http://localhost:8080
- **Image Service**: http://localhost:8081

**Note**: The image service uses Sharp for image processing. On Linux, you may need to install system dependencies:
```bash
# Ubuntu/Debian
sudo apt-get install libvips-dev

# macOS (via Homebrew)
brew install vips
```

### Option 2: Using Docker (Optional)

If you prefer using Docker for the image service:

**Terminal 1: Start Image Service**
```bash
docker-compose up -d
```

**Terminal 2: Start Next.js App**
```bash
pnpm dev
```

### Development Workflow

1. **First Time Setup**:
   ```bash
   # Install dependencies
   pnpm install
   
   # Set up environment variables
   cp .env.local.example .env.local
   # Edit .env.local with your credentials
   
   # Start image service (Terminal 1)
   pnpm --filter image-service dev
   
   # Start Next.js app (Terminal 2)
   pnpm dev
   ```

2. **Daily Development**:
   ```bash
   # Terminal 1: Start image service
   pnpm --filter image-service dev
   
   # Terminal 2: Start Next.js app
   pnpm dev
   ```

3. **Stopping Services**:
   ```bash
   # Stop image service: Press Ctrl+C in Terminal 1
   # Stop Next.js: Press Ctrl+C in Terminal 2
   ```

### Troubleshooting

**Environment variables not loading?**
- Ensure file is named `.env.local` (not `.env.local.example`)
- Restart the dev server after creating/modifying `.env.local`
- Check that variables are in the correct location (root or package directory)

**Image service not connecting?**
- Verify `NEXT_PUBLIC_IMAGE_SERVICE_URL` is set to `http://localhost:8081`
- Check that the image service is running: `curl http://localhost:8081/health`
- Ensure the image service process is running (check Terminal 1)
- If using Docker: `docker-compose ps` to check container status

**Health Check Endpoints:**
- Next.js app: `http://localhost:8080/api/health`
- Image service: `http://localhost:8081/health`
- Both endpoints return detailed status including database and service connectivity

**Port already in use?**
- Quick fix: `pnpm kill:ports` (kills processes on 8080 and 8081)
- Kill process on port 8080: `kill -9 $(lsof -ti:8080)` or `pkill -f "next dev"`
- Kill process on port 8081: `kill -9 $(lsof -ti:8081)`
- Nuclear option: `killall -9 node` (kills all Node processes)
- Or use different ports: `PORT=9002 pnpm dev`

**Multiple services trying to use port 8080?**
- This happens when running `pnpm dev` in multiple terminals or when `dev:all` has conflicts
- Solution: Use separate terminals (Terminal 1: `pnpm image-service:dev`, Terminal 2: `pnpm dev`)
- Or run `pnpm kill:ports` before starting
- See [Multiple Services Port Conflict Guide](docs/multiple-services-port-8080.md) for details

**Database connection issues?**
- Verify database URL and keys are correct in `.env.local`
- Check that your database is accessible
- Ensure migrations have been applied

For more details, see [Environment Setup Guide](docs/environment-setup.md) or [Quick Start Guide](QUICKSTART.md).

### Environment Variables

**Required for local development:**

| Variable | Description | Example |
|----------|-------------|---------|
| `NEXT_PUBLIC_DATABASE_URL` | Database connection URL | `http://localhost:54321` |
| `NEXT_PUBLIC_DATABASE_ANON_KEY` | Database anonymous key | `eyJhbGc...` |
| `DATABASE_URL` | Database URL for image service | `http://localhost:54321` |
| `DATABASE_SERVICE_ROLE_KEY` | Service role key for image service | `eyJhbGc...` |
| `NEXT_PUBLIC_IMAGE_SERVICE_URL` | Image service URL | `http://localhost:8081` |

**Optional (Next.js):**

| Variable | Description | When to use |
|----------|-------------|-------------|
| `NEXT_PUBLIC_CDN_URL` | Hostname for `GET /processed/*` in the browser | **Strongly recommended in production** so Cloudflare (or another CDN) can cache images. Can match `NEXT_PUBLIC_IMAGE_SERVICE_URL`. |
| `PORT` | Image service port | Custom port (default: 8081) |
| `NODE_ENV` | Node environment | Development/Production |

**Optional (image service — origin protection):**

| Variable | Default | Description |
|----------|---------|-------------|
| `MAX_CONCURRENT_IMAGE_REQUESTS` | `50` | Max simultaneous `GET /processed/*` handlers (also applies to `/videos/*.webp` thumbnails) |
| `MAX_QUEUED_IMAGE_REQUESTS` | `2000` | Max requests waiting for a slot |
| `MAX_CONCURRENT_VIDEO_STREAMS` | `8` | Max simultaneous in-flight video stream responses (`/videos/*.mp4` etc.). Kept small so long-lived streaming requests cannot starve image thumbnails. |
| `MAX_QUEUED_VIDEO_STREAMS` | `200` | Max video stream requests waiting for a slot |
| `VIDEO_QUEUE_TIMEOUT_MS` | `30000` | How long a queued video stream request waits before returning 503 |

See [Environment Setup Guide](docs/environment-setup.md) and [CDN vs image service](docs/cdn-vs-image-service.md).

## Project Structure

```
memories/
├── packages/
│   ├── app/              # Next.js application
│   ├── image-service/    # On-prem image processing service
│   └── shared/          # Shared types and utilities
├── database/
│   └── migrations/      # Database migrations
├── docs/                # Documentation
├── .github/
│   └── workflows/
│       └── deploy-local.yml  # CI/CD workflow
├── docker-compose.yml    # Docker configuration (development)
└── docker-compose.prod.yml  # Docker production override (uses pre-built image)
```

## Development

### Available Scripts

**Root level (monorepo):**
```bash
pnpm dev              # Start Next.js app in development mode
pnpm dev:all          # Start both Next.js app and image service (safe, sequential)
pnpm dev:all:parallel # Start both services in parallel (may have port conflicts)
pnpm build            # Build Next.js app for production
pnpm start            # Start Next.js app in production mode
pnpm lint             # Lint all packages
pnpm type-check       # Type check all packages
pnpm kill:ports       # Free ports 8080 and 8081
```

**Image Service (Local - Recommended):**
```bash
pnpm image-service:dev    # Start image service locally (development)
pnpm --filter image-service dev    # Alternative: same as above
pnpm image-service:build  # Build image service
pnpm image-service:start  # Start image service (production)
```

**Image Service (Docker - Optional):**
```bash
docker-compose up -d        # Start image service in background
docker-compose up           # Start image service (foreground)
docker-compose down         # Stop image service
docker-compose logs -f      # View image service logs
docker-compose ps           # Check service status
```

### Development Tips

- **Hot Reload**: Next.js and the image service both support hot reload during development
- **Environment Variables**: Changes to `.env.local` require restarting the dev server
- **Database Changes**: After schema changes, restart the Next.js app to pick up new types
- **Image Service Logs**: Check the terminal where you ran `pnpm --filter image-service dev` for logs
- **Sharp Dependencies**: If image processing fails, ensure system dependencies for Sharp are installed (see Option 1 above)

## Deployment

### Automatic CI/CD Deployment (Recommended)

The project uses a two-stage CI/CD pipeline:

1. **Build Stage** (GitHub CI/CD):
   - Builds and publishes Docker image to GitHub Container Registry
   - Runs on GitHub-hosted runners (free for public repos)
   - Creates tagged images: `latest`, `{commit-sha}`, `{branch-name}`

2. **Deploy Stage** (Self-hosted Runner):
   - Runs on your remote server (self-hosted runner)
   - Pulls the published Docker image
   - Deploys using Docker Compose
   - Automatically triggered after successful build

**Setup Steps:**

1. **Set up self-hosted runner** on your remote server:
   ```bash
   # Run the setup script
   ./scripts/setup-github-runner.sh
   ```

2. **Configure GitHub Secrets**:
   - Go to repository → Settings → Secrets and variables → Actions
   - **Required for deployment** (when deploy job is enabled): `DATABASE_URL`, `DATABASE_SERVICE_ROLE_KEY`
   
   **Note**: No secrets are required for the build step since we only build the image-service API, not the Next.js UI.

3. **Push to GitHub**: Every push to `main` automatically:
   - Builds and publishes Docker image (GitHub CI/CD)
   - Deploys to your remote server (self-hosted runner)

**Image Location:**
- Published to: `ghcr.io/{your-username}/memories-image-service:latest`
- View images: Repository → Packages

See [GitHub Self-Hosted Deployment Guide](docs/github-self-hosted-deployment.md) for detailed setup instructions.

### Next.js App (Vercel)

1. Connect your repository to Vercel
2. Set environment variables in Vercel dashboard
3. Deploy

### Image Service (Manual Deployment)

If you prefer manual deployment:

1. Build Docker image:
```bash
cd packages/image-service
docker build -t memories-image-service .
```

2. Run with Docker Compose:
```bash
docker-compose up -d
```

3. Set up Cloudflare Tunnel (see `docs/cloudflare-setup.md`)

## Database Schema

- `galleries`: User galleries/events
- `photos`: Photo metadata and storage paths
- `visits`: Analytics visit tracking

See `database/migrations/001_initial_schema.sql` for full schema.

## Image Processing Pipeline

1. User uploads image via Next.js app
2. Image sent to on-prem image service
3. Service processes image:
   - Saves original
   - Converts to WebP
   - Generates thumbnail
4. Metadata stored in database
5. Images served via CDN (when configured) with long TTL; origin applies concurrency limits on `/processed/*`

## CDN Setup

See `docs/cloudflare-setup.md` for detailed Cloudflare Tunnel and CDN configuration.

## License

MIT
