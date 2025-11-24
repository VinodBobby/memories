#!/bin/bash

# Script to remove GitHub Actions self-hosted runner

set -e

RUNNER_DIR="$HOME/actions-runner"

if [ ! -d "$RUNNER_DIR" ]; then
    echo "Runner directory not found at $RUNNER_DIR"
    exit 1
fi

cd "$RUNNER_DIR"

# Stop and uninstall service
OS=$(uname -s | tr '[:upper:]' '[:lower:]')
if [ "$OS" = "linux" ]; then
    echo "Stopping systemd service..."
    sudo ./svc.sh stop || true
    sudo ./svc.sh uninstall || true
elif [ "$OS" = "darwin" ]; then
    echo "Stopping launchd service..."
    ./svc.sh stop || true
    ./svc.sh uninstall || true
fi

# Get token for removal
echo ""
echo "You need a Personal Access Token (PAT) with 'repo' and 'workflow' permissions"
read -p "Enter your GitHub Personal Access Token: " GITHUB_TOKEN
if [ -z "$GITHUB_TOKEN" ]; then
    echo "GitHub token is required"
    exit 1
fi

# Remove runner
echo "Removing runner from GitHub..."
./config.sh remove --token "$GITHUB_TOKEN" || true

# Remove directory
echo "Removing runner directory..."
cd "$HOME"
rm -rf "$RUNNER_DIR"

echo ""
echo "✅ Runner removed successfully!"


