#!/bin/bash

# Setup script for GitHub Actions self-hosted runner
# This script sets up a self-hosted runner on your local machine

set -e

echo "=========================================="
echo "GitHub Actions Self-Hosted Runner Setup"
echo "=========================================="
echo ""

# Check if running as root
if [ "$EUID" -eq 0 ]; then 
   echo "Please do not run this script as root"
   exit 1
fi

# Get repository URL
read -p "Enter your GitHub repository URL (e.g., https://github.com/username/repo): " REPO_URL
if [ -z "$REPO_URL" ]; then
    echo "Repository URL is required"
    exit 1
fi

# Get GitHub token
echo ""
echo "You need a Personal Access Token (PAT) with 'repo' and 'workflow' permissions"
echo "Create one at: https://github.com/settings/tokens"
read -p "Enter your GitHub Personal Access Token: " GITHUB_TOKEN
if [ -z "$GITHUB_TOKEN" ]; then
    echo "GitHub token is required"
    exit 1
fi

# Extract owner and repo from URL
if [[ $REPO_URL =~ github.com[:/]([^/]+)/([^/]+)(\.git)?$ ]]; then
    OWNER="${BASH_REMATCH[1]}"
    REPO="${BASH_REMATCH[2]}"
    REPO="${REPO%.git}"  # Remove .git if present
else
    echo "Invalid repository URL format"
    exit 1
fi

echo ""
echo "Repository: $OWNER/$REPO"
echo ""

# Create runner directory
RUNNER_DIR="$HOME/actions-runner"
if [ -d "$RUNNER_DIR" ]; then
    echo "Runner directory already exists at $RUNNER_DIR"
    read -p "Do you want to remove it and start fresh? (y/n): " REMOVE
    if [ "$REMOVE" = "y" ]; then
        echo "Removing existing runner..."
        cd "$RUNNER_DIR" && ./config.sh remove --token "$GITHUB_TOKEN" || true
        rm -rf "$RUNNER_DIR"
    else
        echo "Keeping existing runner. Exiting."
        exit 0
    fi
fi

# Create directory
mkdir -p "$RUNNER_DIR"
cd "$RUNNER_DIR"

# Download runner
echo "Downloading runner..."
ARCH=$(uname -m)
if [ "$ARCH" = "x86_64" ]; then
    RUNNER_ARCH="x64"
elif [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
    RUNNER_ARCH="arm64"
else
    echo "Unsupported architecture: $ARCH"
    exit 1
fi

OS=$(uname -s | tr '[:upper:]' '[:lower:]')
RUNNER_VERSION=$(curl -s https://api.github.com/repos/actions/runner/releases/latest | grep '"tag_name":' | sed -E 's/.*"([^"]+)".*/\1/')

echo "Downloading runner version $RUNNER_VERSION for $OS-$RUNNER_ARCH..."

if [ "$OS" = "linux" ]; then
    curl -o actions-runner.tar.gz -L "https://github.com/actions/runner/releases/download/$RUNNER_VERSION/actions-runner-$OS-$RUNNER_ARCH-$RUNNER_VERSION.tar.gz"
    tar xzf ./actions-runner.tar.gz
elif [ "$OS" = "darwin" ]; then
    curl -o actions-runner.tar.gz -L "https://github.com/actions/runner/releases/download/$RUNNER_VERSION/actions-runner-$OS-$RUNNER_ARCH-$RUNNER_VERSION.tar.gz"
    tar xzf ./actions-runner.tar.gz
else
    echo "Unsupported OS: $OS"
    exit 1
fi

# Configure runner
echo ""
echo "Configuring runner..."
./config.sh --url "$REPO_URL" --token "$GITHUB_TOKEN" --name "$(hostname)-runner" --work "_work" --unattended

# Create systemd service (Linux) or launchd plist (macOS)
if [ "$OS" = "linux" ]; then
    echo ""
    echo "Creating systemd service..."
    sudo ./svc.sh install
    echo "Starting service..."
    sudo ./svc.sh start
    echo ""
    echo "✅ Runner installed as systemd service"
    echo "   Status: sudo systemctl status actions.runner.$OWNER-$REPO.$(hostname)-runner.service"
    echo "   Logs: sudo journalctl -u actions.runner.$OWNER-$REPO.$(hostname)-runner.service -f"
elif [ "$OS" = "darwin" ]; then
    echo ""
    echo "Creating launchd service..."
    ./svc.sh install
    echo "Starting service..."
    ./svc.sh start
    echo ""
    echo "✅ Runner installed as launchd service"
    echo "   Status: launchctl list | grep actions.runner"
    echo "   Logs: tail -f ~/Library/Logs/actions-runner.log"
fi

echo ""
echo "=========================================="
echo "✅ Setup Complete!"
echo "=========================================="
echo ""
echo "Your self-hosted runner is now configured and running."
echo "It will automatically pick up jobs from GitHub Actions."
echo ""
echo "To check runner status:"
if [ "$OS" = "linux" ]; then
    echo "  sudo systemctl status actions.runner.$OWNER-$REPO.$(hostname)-runner.service"
else
    echo "  launchctl list | grep actions.runner"
fi
echo ""
echo "To remove the runner later:"
echo "  cd $RUNNER_DIR"
echo "  ./config.sh remove --token <YOUR_TOKEN>"
echo ""


