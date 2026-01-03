# Container Not Running After Deployment - Troubleshooting Guide

## Symptoms
- GitHub Actions deployment shows as successful
- Container is not running on the server
- Service is not accessible

## Quick Diagnosis

Run the diagnostic script:
```bash
./scripts/manage-volumes.sh --diagnose
# Or use the legacy alias:
./scripts/diagnose-container.sh
```

## Common Causes and Solutions

### 1. Container Crashes Immediately After Startup

**Check container logs:**
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs image-service
```

**Common causes:**
- Missing environment variables (DATABASE_URL, DATABASE_SERVICE_ROLE_KEY)
- Volume mount failures
- Port conflicts
- Directory permission issues

**Solution:**
- Verify environment variables are set in GitHub Secrets
- Check volume mount paths exist and are accessible
- Ensure port 8081 is not in use: `lsof -i :8081`
- Verify directory permissions on mounted volumes

### 2. Container Exits After Health Check Passes

**Check:**
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps -a
```

**Look for:**
- Exit code (should be 0 for normal exit, non-zero for errors)
- Restart count (high count indicates crash loop)

**Solution:**
- Check logs for unhandled errors
- Verify all required environment variables are present
- Check for uncaught exceptions in application code

### 3. Restart Policy Not Working

**Current policy:** `restart: unless-stopped`

**Check if container is stopped:**
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps -a
```

**If container shows as "Exited" or "Stopped":**
```bash
# Restart manually
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d

# Or restart the specific service
docker compose -f docker-compose.yml -f docker-compose.prod.yml restart image-service
```

### 4. Environment Variables Not Set

**Verify in workflow:**
- Check GitHub Actions logs for "Environment Variables Verification"
- Ensure DATABASE_URL and DATABASE_SERVICE_ROLE_KEY are set

**Verify in container:**
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec image-service env | grep -E "DATABASE|PORT|UPLOAD|PROCESSED"
```

### 5. Volume Mount Issues

**Check if volumes are mounted:**
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec image-service ls -la /app/uploads
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec image-service ls -la /app/processed
```

**Check host directories:**
```bash
ls -la /media/usbdrive/memories/uploads
ls -la /media/usbdrive/memories/processed
```

**If directories don't exist:**
- Ensure USB drive is mounted at `/media/usbdrive`
- Check directory permissions
- Verify workflow created directories successfully

### 6. Port Conflicts

**Check if port is in use:**
```bash
lsof -i :8081
netstat -tulpn | grep 8081
```

**If port is in use:**
- Stop the conflicting service
- Or change the port in docker-compose.yml and environment variables

### 7. Image Pull Issues

**Check if image was pulled:**
```bash
docker images | grep memories-image-service
```

**If image is missing:**
- Check GitHub Container Registry authentication
- Verify image was published in build job
- Manually pull: `docker pull ghcr.io/{owner}/memories-image-service:latest`

## Manual Recovery Steps

1. **Check current status:**
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml ps -a
   ```

2. **View logs:**
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml logs --tail=100 image-service
   ```

3. **Restart container:**
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
   ```

4. **Verify it's running:**
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
   curl http://localhost:8081/health
   ```

5. **If still failing, check environment:**
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml config
   ```

## Prevention

The deployment workflow now includes:
- Post-deployment verification (waits 30 seconds and checks container is still running)
- Better error handling in the application startup code
- Improved logging for startup failures

## Getting Help

If the issue persists:
1. Run the diagnostic script: `./scripts/manage-volumes.sh --diagnose`
2. Verify volume mounts: `./scripts/manage-volumes.sh --verify`
3. Fix volume issues: `./scripts/manage-volumes.sh --fix`
4. Check GitHub Actions logs for the deployment run
5. Review container logs: `docker compose logs image-service`
6. Verify all environment variables are set correctly

