# GitHub Self-Hosted Runner Deployment Guide

This guide explains how to set up automatic deployment from GitHub to your local machine using a self-hosted GitHub Actions runner. This solution is **completely free** - no additional services or costs required.

## Overview

The deployment uses a two-stage CI/CD pipeline:

**Stage 1: Build and Publish** (GitHub CI/CD)
- Runs on GitHub-hosted runners (`ubuntu-latest`)
- Builds only the image-service and shared packages (not the Next.js UI)
- Builds and publishes Docker image to GitHub Container Registry
- Creates multiple tags: `latest`, `{commit-sha}`, `{branch-name}`

**Stage 2: Deploy** (Self-hosted Runner)
- Runs on your remote server (self-hosted runner)
- Pulls the published Docker image from GitHub Container Registry
- Deploys using Docker Compose
- Verifies services are healthy

When you push code to GitHub:
1. Build job runs on GitHub CI/CD (builds and publishes image)
2. Deploy job runs on your self-hosted runner (pulls image and deploys)
3. Services are automatically updated with the new image

## Prerequisites

**Remote Server (Self-hosted Runner):**
- Docker and Docker Compose installed
- Git installed
- Internet connection
- Access to GitHub Container Registry (automatic via GITHUB_TOKEN)

**GitHub Repository:**
- Public or private repository
- GitHub Secrets configured:
  - `DATABASE_URL` - Database connection URL
  - `DATABASE_SERVICE_ROLE_KEY` - Database service role key

**Optional (for initial setup):**
- GitHub Personal Access Token (PAT) with `repo` and `workflow` permissions (only needed for runner setup)

## Step 1: Create GitHub Personal Access Token

1. Go to [GitHub Settings → Developer settings → Personal access tokens → Tokens (classic)](https://github.com/settings/tokens)
2. Click **"Generate new token (classic)"**
3. Give it a name: `Self-Hosted Runner`
4. Select scopes:
   - ✅ `repo` (Full control of private repositories)
   - ✅ `workflow` (Update GitHub Action workflows)
5. Click **"Generate token"**
6. **Copy the token immediately** (you won't see it again)

## Step 2: Set Up Self-Hosted Runner

### Option A: Automated Setup (Recommended)

Run the setup script:

```bash
# Make script executable
chmod +x scripts/setup-github-runner.sh

# Run setup
./scripts/setup-github-runner.sh
```

The script will:
- Download the GitHub Actions runner
- Configure it for your repository
- Install it as a system service (runs automatically on boot)
- Start the runner

### Option B: Manual Setup

If you prefer to set up manually:

```bash
# Create runner directory
mkdir -p ~/actions-runner
cd ~/actions-runner

# Download runner (Linux x64)
curl -o actions-runner.tar.gz -L https://github.com/actions/runner/releases/download/v2.311.0/actions-runner-linux-x64-2.311.0.tar.gz
tar xzf ./actions-runner.tar.gz

# Configure runner
./config.sh --url https://github.com/YOUR_USERNAME/YOUR_REPO --token YOUR_PAT --name "$(hostname)-runner"

# Install as service (Linux)
sudo ./svc.sh install
sudo ./svc.sh start
```

## Step 3: Verify Runner is Active

1. Go to your GitHub repository
2. Click **Settings** → **Actions** → **Runners**
3. You should see your runner listed as "Online" (green dot)

## Step 4: Configure GitHub Secrets

Before deploying, you need to set up GitHub Secrets:

1. Go to your repository → **Settings** → **Secrets and variables** → **Actions**
2. Click **"New repository secret"**
3. Add the following secrets:

### Required for Build

**Note**: The build process only builds the image-service and shared packages, not the Next.js UI. No environment variables are required for the build step since we're not building the Next.js app.

### Required for Deployment (Docker Containers)

These are used by the deployment workflow to configure the Docker containers:

- **Name**: `DATABASE_URL`
  **Value**: Your database connection URL (e.g., `https://your-project.supabase.co`)
  
- **Name**: `DATABASE_SERVICE_ROLE_KEY`
  **Value**: Your database service role key

**Note**: The build process only builds the image-service API, not the Next.js UI. Therefore, no `NEXT_PUBLIC_*` environment variables are needed for the build step.

## Step 5: Test Deployment

### Test the Workflow

1. Make a small change to your code
2. Commit and push:
   ```bash
   git add .
   git commit -m "Test deployment"
   git push origin main
   ```
3. Go to **Actions** tab in GitHub
4. You should see a workflow run with two jobs:
   - **build-and-publish**: Builds and publishes Docker image (GitHub CI/CD)
   - **deploy**: Pulls image and deploys (self-hosted runner)
5. Click on the workflow run to see the progress

### Storage Mount Guard (Raspberry Pi)

If you are using an external USB drive (especially **NTFS/FUSE**) for `UPLOAD_VOLUME` / `PROCESSED_VOLUME`, run this guard on the Pi runner **before** `docker-compose up`:

```bash
UPLOAD_VOLUME=/mnt/memories/uploads PROCESSED_VOLUME=/mnt/memories/processed ./scripts/ensure-storage-mounted.sh
```

If it fails, fix the host mount (recommended: ext4; if using NTFS ensure `ntfs-3g` + `allow_other` + `uid/gid/umask` and `/etc/fuse.conf` has `user_allow_other`).

### Manual Trigger

You can also trigger the workflow manually:
1. Go to **Actions** tab
2. Select **"Deploy to Production"** workflow
3. Click **"Run workflow"**
4. Select branch and click **"Run workflow"**

### View Published Images

After the build job completes, you can view the published Docker images:
1. Go to your repository → **Packages**
2. You should see `memories-image-service` package
3. Click to view all image tags and versions

## Step 6: Monitor Deployments

### View Workflow Runs

- **GitHub**: Go to **Actions** tab to see all runs
- **Local**: Check runner logs

### Check Runner Status

**Linux:**
```bash
# Check service status
sudo systemctl status actions.runner.*.service

# View logs
sudo journalctl -u actions.runner.*.service -f
```

**macOS:**
```bash
# Check service status
launchctl list | grep actions.runner

# View logs
tail -f ~/Library/Logs/actions-runner.log
```

### Check Docker Containers

```bash
# Check container status
docker-compose -f docker-compose.yml -f docker-compose.prod.yml ps

# View logs
docker-compose -f docker-compose.yml -f docker-compose.prod.yml logs -f

# Check image service health
curl http://localhost:8081/health

# View pulled images
docker images | grep memories-image-service
```

## Configuration

### Workflow File

The workflow is located at `.github/workflows/deploy-local.yml`. It consists of two jobs:

1. **build-and-publish**: Runs on GitHub CI/CD
   - Builds application
   - Builds and publishes Docker image
   - Creates tags: `latest`, `{commit-sha}`, `{branch-name}`

2. **deploy**: Runs on self-hosted runner
   - Pulls published Docker image
   - Deploys using Docker Compose with production override

You can customize:
- **Branches**: Change which branches trigger deployment
- **Build steps**: Modify build commands
- **Image tags**: Adjust tagging strategy
- **Health checks**: Adjust timeout and retry logic
- **Cleanup**: Change how old images are cleaned up

### Docker Compose Files

- `docker-compose.yml`: Base configuration (builds image locally)
- `docker-compose.prod.yml`: Production override (uses pre-built image)

The production override uses the `DOCKER_IMAGE` environment variable set by the workflow.

### Environment Variables

The workflow uses GitHub Secrets for sensitive data:

**For Build Stage:**
- No environment variables required (only building image-service, not Next.js UI)

**For Deploy Stage (Docker Containers):**
- `DATABASE_URL`: Set in GitHub Secrets
- `DATABASE_SERVICE_ROLE_KEY`: Set in GitHub Secrets

**Important**: The build process only builds the image-service API and shared packages. The Next.js UI is not built as part of this workflow, so no `NEXT_PUBLIC_*` environment variables are needed.

## Troubleshooting

### Runner Not Picking Up Jobs

**Problem**: Runner shows as offline or not receiving jobs

**Solutions:**
1. Check runner status: `sudo systemctl status actions.runner.*.service`
2. Restart runner: `sudo systemctl restart actions.runner.*.service`
3. Check GitHub repository settings → Actions → Runners
4. Verify runner is online (green dot)

### Deployment Fails

**Problem**: Workflow fails during deployment

**Solutions:**
1. Check workflow logs in GitHub Actions tab
2. Verify Docker is running: `docker ps`
3. Check Docker Compose: `docker-compose ps`
4. Verify environment variables are set
5. Check disk space: `df -h`

### Build Failures

**Problem**: Build job fails with TypeScript or build errors

**Solutions:**
1. Check the build logs for specific errors
2. Verify all dependencies are correctly installed
3. Ensure the shared package builds successfully before image-service
4. Check for TypeScript errors in the image-service or shared packages

**Problem**: Build job fails on GitHub CI/CD

**Solutions:**
1. Check workflow logs in GitHub Actions tab
2. Verify all dependencies are in `package.json`
3. Check for build errors in the logs
4. Verify Dockerfile is correct
5. Check GitHub Container Registry permissions
6. Ensure all required environment variables are set as GitHub Secrets

**Problem**: Image not published

**Solutions:**
1. Check if build job completed successfully
2. Verify GitHub Container Registry authentication
3. Check repository → Packages for published images
4. Ensure `GITHUB_TOKEN` has write permissions

### Service Not Healthy

**Problem**: Health check fails after deployment

**Solutions:**
1. Check container logs: `docker-compose -f docker-compose.yml -f docker-compose.prod.yml logs image-service`
2. Verify port 8081 is not in use: `lsof -i :8081`
3. Check health endpoint manually: `curl http://localhost:8081/health`
4. Verify environment variables are set correctly (DATABASE_URL, DATABASE_SERVICE_ROLE_KEY)
5. Check if image was pulled successfully: `docker images | grep memories-image-service`
6. Increase timeout in workflow file if needed
7. Verify Docker image is accessible: `docker pull ghcr.io/{owner}/memories-image-service:latest`

### Permission Issues

**Problem**: Runner can't access Docker or files

**Solutions:**
1. Add user to docker group: `sudo usermod -aG docker $USER`
2. Log out and back in (or restart runner service)
3. Check file permissions on project directory
4. Verify runner user has access to Docker socket
5. Test Docker access: `sudo -u <runner-user> docker ps`

### Image Pull Failures

**Problem**: Cannot pull image from GitHub Container Registry

**Solutions:**
1. Verify runner is authenticated: Check workflow logs for login step
2. Check GitHub Container Registry permissions (Settings → Actions → General → Workflow permissions)
3. Ensure package visibility is correct (Settings → Packages → memories-image-service → Package settings)
4. For private repos, ensure runner has access to packages
5. Try manual pull: `docker pull ghcr.io/{owner}/memories-image-service:latest`

## Security Considerations

### Runner Security

- **Isolation**: The runner has access to your local machine
- **Secrets**: Never commit secrets to the repository
- **Network**: Runner needs internet access to GitHub
- **Updates**: Keep runner updated to latest version

### Best Practices

1. **Use PAT with minimal permissions**: Only `repo` and `workflow` scopes
2. **Rotate tokens regularly**: Update PAT every 90 days
3. **Monitor runner logs**: Check for suspicious activity
4. **Limit runner to specific repositories**: Use repository-level runners
5. **Use secrets for sensitive data**: Store in GitHub Secrets, not in code

## Removing the Runner

If you need to remove the self-hosted runner:

### Option A: Automated Removal

```bash
chmod +x scripts/remove-github-runner.sh
./scripts/remove-github-runner.sh
```

### Option B: Manual Removal

```bash
cd ~/actions-runner

# Stop and uninstall service
sudo ./svc.sh stop
sudo ./svc.sh uninstall

# Remove from GitHub (need token)
./config.sh remove --token YOUR_PAT

# Remove directory
cd ~
rm -rf ~/actions-runner
```

Then remove from GitHub:
1. Go to repository → **Settings** → **Actions** → **Runners**
2. Click the runner
3. Click **"Remove"**

## Advanced Configuration

### Multiple Runners

You can set up multiple runners for:
- Different environments (dev, staging, prod)
- Different machines
- Load distribution

Each runner needs a unique name.

### Custom Workflow Triggers

Modify `.github/workflows/deploy-local.yml` to trigger on:
- Specific paths: `paths: ['packages/**']`
- Tags: `tags: ['v*']`
- Pull requests: `pull_request:`
- Scheduled: `schedule:`

### Notifications

Add notification steps to the workflow:
- Email on failure
- Slack/Discord webhooks
- Telegram bot messages

## Cost

**This solution is cost-effective:**
- ✅ **Build stage**: Free for public repos, 2000 minutes/month for private repos (GitHub-hosted runners)
- ✅ **Deploy stage**: Unlimited free (self-hosted runners)
- ✅ **Docker images**: Free storage on GitHub Container Registry (within limits)
- ✅ **No cloud hosting costs** for the image service (runs on your server)
- ⚠️ **Note**: Private repos may use GitHub Actions minutes for the build stage

## Alternative Solutions

If self-hosted runner doesn't work for you:

1. **GitHub Webhook + Local Script**: Set up a webhook receiver that triggers a local script
2. **Polling Script**: Cron job that checks for updates and deploys
3. **Watchtower**: Docker container that auto-updates containers (simpler but less control)

## Additional Resources

- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Self-Hosted Runners Guide](https://docs.github.com/en/actions/hosting-your-own-runners)
- [Docker Compose Documentation](https://docs.docker.com/compose/)

## Summary

With this setup:
- ✅ **Two-stage CI/CD**: Build on GitHub CI/CD, deploy on your server
- ✅ **Automatic deployment** on every push to main
- ✅ **Docker images** published to GitHub Container Registry
- ✅ **Versioned images** with commit SHA and branch tags
- ✅ **Full control** over deployment process
- ✅ **Easy monitoring** via GitHub Actions and Docker logs
- ✅ **Cost-effective**: Free for public repos, minimal cost for private repos

**Workflow:**
1. Push code to GitHub → Triggers build job
2. Build job runs on GitHub CI/CD → Publishes Docker image
3. Deploy job runs on self-hosted runner → Pulls and deploys image
4. Services automatically updated with latest version

Your remote server will automatically deploy whenever you push code to GitHub!


