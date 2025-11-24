# GitHub Self-Hosted Runner Deployment Guide

This guide explains how to set up automatic deployment from GitHub to your local machine using a self-hosted GitHub Actions runner. This solution is **completely free** - no additional services or costs required.

## Overview

When you push code to GitHub, a GitHub Actions workflow will:
1. Trigger on your local machine (self-hosted runner)
2. Pull the latest code
3. Build the application
4. Rebuild and restart Docker containers
5. Verify services are healthy

## Prerequisites

- Local machine with:
  - Docker and Docker Compose installed
  - Node.js 20+ and pnpm installed
  - Git installed
  - Internet connection
- GitHub repository (public or private)
- GitHub Personal Access Token (PAT) with `repo` and `workflow` permissions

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

## Step 4: Test Deployment

### Test the Workflow

1. Make a small change to your code
2. Commit and push:
   ```bash
   git add .
   git commit -m "Test deployment"
   git push origin main
   ```
3. Go to **Actions** tab in GitHub
4. You should see a workflow run start automatically
5. Click on it to see the deployment progress

### Manual Trigger

You can also trigger the workflow manually:
1. Go to **Actions** tab
2. Select **"Deploy to Local Machine"** workflow
3. Click **"Run workflow"**
4. Select branch and click **"Run workflow"**

## Step 5: Monitor Deployments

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
docker-compose ps

# View logs
docker-compose logs -f

# Check image service health
curl http://localhost:8081/health
```

## Configuration

### Workflow File

The workflow is located at `.github/workflows/deploy-local.yml`. You can customize:

- **Branches**: Change which branches trigger deployment
- **Build steps**: Modify build commands
- **Health checks**: Adjust timeout and retry logic
- **Cleanup**: Change how old images are cleaned up

### Environment Variables

The workflow uses environment variables from your local machine. Ensure:

- `.env.local` exists with required variables
- Docker Compose can access environment variables
- External storage paths are configured (if using)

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

**Problem**: Build step fails

**Solutions:**
1. Check Node.js version: `node --version` (should be 20+)
2. Check pnpm is installed: `pnpm --version`
3. Clear node_modules and reinstall: `rm -rf node_modules && pnpm install`
4. Check build logs in GitHub Actions

### Service Not Healthy

**Problem**: Health check fails

**Solutions:**
1. Check container logs: `docker-compose logs image-service`
2. Verify port 8081 is not in use: `lsof -i :8081`
3. Check health endpoint manually: `curl http://localhost:8081/health`
4. Increase timeout in workflow file if needed

### Permission Issues

**Problem**: Runner can't access Docker or files

**Solutions:**
1. Add user to docker group: `sudo usermod -aG docker $USER`
2. Log out and back in
3. Check file permissions on project directory
4. Verify runner user has access to Docker socket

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

**This solution is completely free:**
- ✅ GitHub Actions: Free for public repos, 2000 minutes/month for private repos
- ✅ Self-hosted runners: Unlimited free
- ✅ No third-party services required
- ✅ No cloud hosting costs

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
- ✅ Automatic deployment on every push to main
- ✅ Zero additional cost
- ✅ Full control over deployment process
- ✅ Runs on your local machine
- ✅ Easy to monitor and troubleshoot

Your local machine will automatically deploy whenever you push code to GitHub!


