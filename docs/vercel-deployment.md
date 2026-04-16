# Vercel Deployment Guide

This guide provides step-by-step instructions for deploying the Memories web app to Vercel.

## Prerequisites

Before deploying to Vercel, ensure you have:

1. **Vercel Account**: Sign up at [vercel.com](https://vercel.com)
2. **GitHub/GitLab/Bitbucket Account**: Your code must be in a Git repository
3. **Database Setup**: PostgreSQL database (e.g., Supabase) with migrations applied
4. **Image Service**: Deployed image service accessible via HTTPS (or local with tunnel)

## Step 1: Prepare Your Repository

### 1.1 Ensure Code is Committed

```bash
# Check git status
git status

# Commit any uncommitted changes
git add .
git commit -m "Prepare for Vercel deployment"
git push origin main
```

### 1.2 Verify Build Configuration

The project uses a monorepo structure. Vercel needs to know:
- **Root Directory**: `packages/app`
- **Build Command**: `pnpm build` (runs from root, filters to app)
- **Output Directory**: `.next` (default for Next.js)

## Step 2: Connect Repository to Vercel

### 2.1 Import Project

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click **"Add New..."** → **"Project"**
3. Import your Git repository
4. Select your repository from the list

### 2.2 Configure Project Settings

**Project Name**: `memories` (or your preferred name)

**Framework Preset**: 
- Select **"Next.js"** (Vercel will auto-detect)

**Root Directory**: 
- Click **"Edit"** next to Root Directory
- Set to: `packages/app`
- **Important**: This must be set in the Vercel dashboard, not in `vercel.json`

**Build and Output Settings**:
- **Build Command**: `cd ../.. && pnpm install && pnpm build`
- **Output Directory**: `.next` (leave default)
- **Install Command**: `pnpm install`

**Note**: A `vercel.json` file is included in the repository root with build configuration. However, `rootDirectory` must be set in the Vercel dashboard (Settings → General → Root Directory).

**Note**: Vercel runs commands from the root directory, so we need to navigate to the monorepo root first.

## Step 3: Configure Environment Variables

### 3.1 Required Environment Variables

Go to **Settings** → **Environment Variables** and add:

#### Database Configuration
```
NEXT_PUBLIC_DATABASE_URL
```
- **Value**: Your Supabase project URL (e.g., `https://xxxxx.supabase.co`)
- **Environment**: Production, Preview, Development

```
NEXT_PUBLIC_DATABASE_ANON_KEY
```
- **Value**: Your Supabase anonymous key
- **Environment**: Production, Preview, Development

#### Image Service Configuration
```
NEXT_PUBLIC_IMAGE_SERVICE_URL
```
- **Value**: The hostname that serves your image service (must handle `POST /api/upload` and `GET /processed/*`), e.g. `https://images.yourdomain.com` or `https://memories-api.yourdomain.com`
- **Environment**: Production, Preview, Development

#### CDN configuration (recommended for production)
```
NEXT_PUBLIC_CDN_URL
```
- **Value**: The hostname the browser should use for `GET /processed/*` (often the same as `NEXT_PUBLIC_IMAGE_SERVICE_URL` when Cloudflare caches `/processed/*` on that hostname)
- **Environment**: Production and Preview

If you omit this in production, the app falls back to `NEXT_PUBLIC_IMAGE_SERVICE_URL` for every image URL and the Next.js build prints a warning—traffic may hammer your image service origin instead of the CDN edge.

### 3.2 Environment Variable Format

For each variable:
1. Click **"Add"**
2. Enter the variable name
3. Enter the value
4. Select environments (Production, Preview, Development)
5. Click **"Save"**

**Important**: 
- Variables prefixed with `NEXT_PUBLIC_` are exposed to the browser
- Never add `DATABASE_SERVICE_ROLE_KEY` as a `NEXT_PUBLIC_` variable
- The image service runs separately and has its own environment variables
 - Updating Vercel environment variables requires a **new deployment** for the changes to take effect

## Step 4: Database Setup

### 4.1 Apply Migrations

Before deploying, ensure your database has all migrations applied:

1. **Connect to your database** (via Supabase dashboard, psql, or your preferred tool)

2. **Run migrations in order**:
   ```sql
   -- Migration 1: Initial schema
   -- File: database/migrations/001_initial_schema.sql
   
   -- Migration 2: User roles
   -- File: database/migrations/002_add_user_roles.sql
   
   -- Migration 3: Move tables to api schema (if needed)
   -- File: database/migrations/003_move_tables_to_api.sql
   ```

3. **Verify tables exist**:
   ```sql
   SELECT table_name, table_schema 
   FROM information_schema.tables 
   WHERE table_schema = 'api'
   ORDER BY table_name;
   ```

   You should see:
   - `galleries`
   - `photos`
   - `visits`
   - `users`

### 4.2 Configure Database Schema

Ensure your Supabase client is configured to use the `api` schema:

- The application uses `Content-Profile: api` header for PostgREST
- Verify your database has the `api` schema created
- All tables should be in the `api` schema (not `public`)

## Step 5: Image Service Setup

### 5.1 Deploy Image Service

The image service must be accessible from Vercel. Options:

**Option A: Deploy to a Server**
- Deploy to your own server (VPS, EC2, etc.)
- Ensure it's accessible via HTTPS
- Update `NEXT_PUBLIC_IMAGE_SERVICE_URL` in Vercel

**Option B: Use Cloudflare Tunnel**
- Set up Cloudflare Tunnel (see `docs/cloudflare-setup.md`)
- Expose your local image service via tunnel
- Use the Cloudflare URL in `NEXT_PUBLIC_IMAGE_SERVICE_URL`

**Option C: Deploy to Railway/Render/Fly.io**
- Deploy the image service to a platform that supports Node.js
- Use the provided URL in `NEXT_PUBLIC_IMAGE_SERVICE_URL`

### 5.2 Image Service Environment Variables

The image service needs its own environment variables (not in Vercel):

```env
DATABASE_URL=https://xxxxx.supabase.co
DATABASE_SERVICE_ROLE_KEY=your-service-role-key
PORT=8081
NODE_ENV=production
```

## Step 6: Configure Vercel Build Settings

### 6.1 Create `vercel.json` (Optional)

If Vercel doesn't auto-detect correctly, create `vercel.json` in the project root:

```json
{
  "buildCommand": "cd packages/app && pnpm install && pnpm build",
  "outputDirectory": "packages/app/.next",
  "installCommand": "pnpm install",
  "framework": "nextjs",
  "rootDirectory": "packages/app"
}
```

**Note**: Vercel should auto-detect Next.js, but this ensures correct configuration.

### 6.2 Node.js Version

Ensure your project specifies Node.js 20+ (Node.js 24 LTS recommended):

- Check `package.json` for `engines.node`
- Vercel will use the specified version

## Step 7: Deploy

### 7.1 Initial Deployment

1. Click **"Deploy"** in the Vercel dashboard
2. Wait for the build to complete
3. Check build logs for any errors

### 7.2 Verify Deployment

1. Visit the deployment URL (provided by Vercel)
2. Test the application:
   - Register a new user
   - Create a gallery
   - Upload a photo
   - Verify images load correctly

### 7.3 Common Build Issues

**Issue: "Cannot find module '@memories/shared'"**
- **Solution**: This happens when workspace dependencies aren't properly resolved
- Ensure `rootDirectory` is set to `packages/app` in Vercel dashboard
- Ensure `next.config.js` includes `transpilePackages: ['@memories/shared']`
- Verify `installCommand` navigates to monorepo root: `cd ../.. && pnpm install --frozen-lockfile`
- Verify `buildCommand` builds shared first: `cd ../.. && pnpm install --frozen-lockfile && pnpm --filter shared build && pnpm --filter app build`
- Verify `pnpm-workspace.yaml` exists in the repository root
- Check build logs to ensure shared package is built before app package

**Issue: "Environment variable not found"**
- **Solution**: Verify all required variables are set in Vercel dashboard
- Check variable names match exactly (case-sensitive)

**Issue: "Database connection failed"**
- **Solution**: Verify `NEXT_PUBLIC_DATABASE_URL` is correct
- Check database allows connections from Vercel IPs
- Ensure Supabase project is not paused

**Issue: "Image service connection failed"**
- **Solution**: Verify `NEXT_PUBLIC_IMAGE_SERVICE_URL` is accessible
- Check CORS settings on image service
- Ensure image service is running and reachable

## Step 8: Configure Custom Domain (Optional)

### 8.1 Add Domain

1. Go to **Settings** → **Domains**
2. Add your custom domain
3. Follow DNS configuration instructions

### 8.2 Update Environment Variables

If using a custom domain, update:
- `NEXT_PUBLIC_IMAGE_SERVICE_URL` (if using subdomain)
- `NEXT_PUBLIC_CDN_URL` (if using CDN)

## Step 9: Set Up Continuous Deployment

### 9.1 Automatic Deployments

Vercel automatically deploys:
- **Production**: Pushes to `main` branch
- **Preview**: Pull requests and other branches

### 9.2 Branch Protection

Configure branch protection in your Git provider:
- Require PR reviews
- Require status checks (Vercel deployment)

## Step 10: Post-Deployment Checklist

- [ ] Database migrations applied
- [ ] All environment variables set in Vercel
- [ ] Image service deployed and accessible
- [ ] Custom domain configured (if applicable)
- [ ] SSL certificate active (automatic with Vercel)
- [ ] Test user registration
- [ ] Test gallery creation
- [ ] Test photo upload
- [ ] Verify images load correctly
- [ ] Check error logs in Vercel dashboard

## Step 11: Monitoring and Maintenance

### 11.1 Vercel Analytics

Enable Vercel Analytics (optional):
- Go to **Analytics** tab
- Enable Web Analytics or Speed Insights

### 11.2 Error Monitoring

Set up error monitoring:
- Vercel Logs (built-in)
- Sentry (optional, requires integration)

### 11.3 Database Monitoring

Monitor your database:
- Supabase Dashboard
- Check connection pool usage
- Monitor query performance

## Troubleshooting

### Build Fails

1. **Check build logs** in Vercel dashboard
2. **Verify Node.js version** (should be 20+, 24 LTS recommended)
3. **Check pnpm version** (should be 8+)
4. **Verify all dependencies** are in `package.json`

### Runtime Errors

1. **Check function logs** in Vercel dashboard
2. **Verify environment variables** are set correctly
3. **Check database connectivity**
4. **Verify image service is accessible**

### Image Upload Fails

1. **Check image service logs**
2. **Verify CORS configuration** on image service
3. **Check `NEXT_PUBLIC_IMAGE_SERVICE_URL`** is correct
4. **Verify image service has database access**

## Additional Resources

- [Vercel Documentation](https://vercel.com/docs)
- [Next.js Deployment](https://nextjs.org/docs/deployment)
- [Supabase Documentation](https://supabase.com/docs)
- [Environment Setup Guide](./environment-setup.md)
- [Cloudflare Setup Guide](./cloudflare-setup.md)

## Support

If you encounter issues:
1. Check Vercel build logs
2. Review environment variable configuration
3. Verify database and image service connectivity
4. Check application logs in Vercel dashboard

