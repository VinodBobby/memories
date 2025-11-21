# Quick Start Guide

## Local Development Setup

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Set Up Environment Variables

**Option A: Root-level `.env.local` (Recommended)**
```bash
cp .env.local.example .env.local
# Edit .env.local with your database credentials
```

**Option B: Package-specific `.env.local` files**
```bash
# For Next.js app
cp packages/app/.env.local.example packages/app/.env.local

# For Image Service
cp packages/image-service/.env.local.example packages/image-service/.env.local
```

### 3. Start Services

**Option A: Separate Terminals (Recommended)**

**Terminal 1: Image Service**
```bash
pnpm image-service:dev
```

**Terminal 2: Next.js App**
```bash
pnpm dev
```

**Option B: Single Command (Both Services)**
```bash
# Start both services in parallel
pnpm dev:all
```

**Alternative: Using Docker (Optional)**
```bash
# Terminal 1: Start image service with Docker
docker-compose up -d

# Terminal 2: Start Next.js app
pnpm dev
```

### 4. Access the Application

- Next.js app: http://localhost:8080
- Image service: http://localhost:8081

## Environment Variables

All `.env.local` files are gitignored. Use `.env.example` files as templates.

See [docs/environment-setup.md](docs/environment-setup.md) for detailed configuration.

## Troubleshooting

### Variables not loading?
1. Ensure file is named `.env.local` (not `.env.local.example`)
2. Restart the dev server after creating/modifying `.env.local`
3. Check file location (root or package directory)

### Next.js not finding variables?
- Variables prefixed with `NEXT_PUBLIC_` are exposed to the browser
- Server-only variables don't need the prefix
- Restart `next dev` after changing environment variables
