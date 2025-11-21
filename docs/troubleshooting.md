# Troubleshooting Guide

## Environment Variables Not Loading

### Issue: "Missing DATABASE_URL or DATABASE_SERVICE_ROLE_KEY"

**Symptoms:**
```
Error: Missing DATABASE_URL or DATABASE_SERVICE_ROLE_KEY environment variables
```

**Solutions:**

1. **Check your `.env.local` file exists:**
   ```bash
   ls -la .env.local
   ```

2. **Verify variables are set (not placeholders):**
   ```bash
   cat .env.local | grep DATABASE
   ```
   
   Make sure you have **actual values**, not placeholders like:
   - ❌ `DATABASE_URL=http://localhost:54321` (placeholder)
   - ❌ `DATABASE_SERVICE_ROLE_KEY=your-local-service-role-key` (placeholder)
   
   Should be:
   - ✅ `DATABASE_URL=https://your-project.supabase.co`
   - ✅ `DATABASE_SERVICE_ROLE_KEY=eyJhbGc...` (actual key)

3. **Check file location:**
   - Root `.env.local` should be at: `/Users/vinod.valluri/Projects/memories/.env.local`
   - Package-specific: `/Users/vinod.valluri/Projects/memories/packages/image-service/.env.local`

4. **Restart the service** after updating `.env.local`:
   ```bash
   # Stop the service (Ctrl+C)
   # Then restart
   pnpm image-service:dev
   ```

5. **Verify dotenv is loading:**
   The image service uses `dotenv` to load environment variables. It checks in this order:
   - `packages/image-service/.env.local`
   - `.env.local` (root)
   - `packages/image-service/.env`
   - `.env` (root)

### Issue: Environment variables work in Next.js but not in Image Service

**Cause:** Next.js automatically loads `.env.local`, but the image service needs `dotenv` package (already included).

**Solution:** Make sure you've run `pnpm install` to install the `dotenv` package.

## Common Issues

### "pnpm: command not found"
- Install pnpm: `npm install -g pnpm`
- See [Installation Guide](installation.md)

### "next: command not found" or "tsx: command not found"
- Run `pnpm install` to install dependencies
- Make sure you're in the project root

### Image Service Port Already in Use
```bash
Error: listen EADDRINUSE: address already in use :::8081
```

**Solution:**
```bash
# Find and kill the process
lsof -ti:8081 | xargs kill -9

# Or use a different port
PORT=9002 pnpm image-service:dev
```

### Database Connection Errors

**Check:**
1. Database URL is correct
2. Database is accessible (not blocked by firewall)
3. Service role key has correct permissions
4. Database migrations have been applied

### Sharp/Image Processing Errors

**On macOS:**
```bash
brew install vips
```

**On Linux:**
```bash
sudo apt-get install libvips-dev
```

Then rebuild:
```bash
pnpm --filter image-service rebuild sharp
```

## Getting Help

1. Check the logs for detailed error messages
2. Verify all environment variables are set correctly
3. Ensure all dependencies are installed: `pnpm install`
4. Check [Installation Guide](installation.md) for setup issues
5. Review [Environment Setup Guide](environment-setup.md) for configuration

