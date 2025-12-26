#!/bin/bash
# Verification script for Raspberry Pi deployment
# Run this on your Raspberry Pi to verify all prerequisites

set -e

echo "=========================================="
echo "Raspberry Pi Deployment Verification"
echo "=========================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

ERRORS=0
WARNINGS=0

check() {
    if [ $? -eq 0 ]; then
        echo -e "${GREEN}✓${NC} $1"
        return 0
    else
        echo -e "${RED}✗${NC} $1"
        ERRORS=$((ERRORS + 1))
        return 1
    fi
}

warn() {
    echo -e "${YELLOW}⚠${NC} $1"
    WARNINGS=$((WARNINGS + 1))
}

echo "1. Checking GitHub Actions Runner..."
echo "-----------------------------------"
if systemctl is-active --quiet actions.runner.*.service 2>/dev/null; then
    echo -e "${GREEN}✓${NC} GitHub Actions runner service is running"
    RUNNER_STATUS=$(systemctl status actions.runner.*.service 2>/dev/null | grep -i "active" | head -1)
    echo "   Status: $RUNNER_STATUS"
else
    echo -e "${RED}✗${NC} GitHub Actions runner service is not running"
    ERRORS=$((ERRORS + 1))
    echo "   Fix: sudo systemctl start actions.runner.*.service"
fi

# Check if runner is online in GitHub (requires manual verification)
echo ""
echo "   → Manual check: Go to GitHub → Settings → Actions → Runners"
echo "     Verify your runner shows as 'Online' (green dot)"
echo ""

echo "2. Checking Docker..."
echo "-----------------------------------"
if command -v docker &> /dev/null; then
    echo -e "${GREEN}✓${NC} Docker is installed"
    docker --version
    docker info > /dev/null 2>&1
    check "Docker daemon is running"
    
    # Check if user can run docker without sudo
    if docker ps > /dev/null 2>&1; then
        echo -e "${GREEN}✓${NC} User has Docker permissions"
    else
        warn "User may need Docker group membership"
        echo "   Fix: sudo usermod -aG docker $USER && newgrp docker"
    fi
else
    echo -e "${RED}✗${NC} Docker is not installed"
    ERRORS=$((ERRORS + 1))
fi

echo ""
echo "3. Checking Docker Compose..."
echo "-----------------------------------"
if command -v docker-compose &> /dev/null; then
    echo -e "${GREEN}✓${NC} Docker Compose is installed"
    docker-compose --version
else
    echo -e "${RED}✗${NC} Docker Compose is not installed"
    ERRORS=$((ERRORS + 1))
fi

echo ""
echo "4. Checking GitHub Container Registry Access..."
echo "-----------------------------------"
# Check if logged in to GHCR
if docker info 2>/dev/null | grep -q "ghcr.io"; then
    echo -e "${GREEN}✓${NC} GitHub Container Registry authentication found"
else
    warn "Not logged in to GitHub Container Registry"
    echo "   Note: Workflow uses GITHUB_TOKEN, but manual test may need:"
    echo "   docker login ghcr.io -u YOUR_USERNAME"
fi

# Try to pull a test image (will fail if not accessible, but that's ok for verification)
echo ""
echo "5. Checking Network Connectivity..."
echo "-----------------------------------"
if ping -c 1 github.com > /dev/null 2>&1; then
    echo -e "${GREEN}✓${NC} Can reach github.com"
else
    echo -e "${RED}✗${NC} Cannot reach github.com"
    ERRORS=$((ERRORS + 1))
fi

if ping -c 1 ghcr.io > /dev/null 2>&1; then
    echo -e "${GREEN}✓${NC} Can reach ghcr.io (GitHub Container Registry)"
else
    echo -e "${RED}✗${NC} Cannot reach ghcr.io"
    ERRORS=$((ERRORS + 1))
fi

echo ""
echo "6. Checking Volume Paths..."
echo "-----------------------------------"
# Check for UPLOAD_VOLUME and PROCESSED_VOLUME from environment or common locations
UPLOAD_PATH="${UPLOAD_VOLUME:-/media/admin/My Passport/memories/uploads}"
PROCESSED_PATH="${PROCESSED_VOLUME:-/media/admin/My Passport/memories/processed}"

if [ -d "$UPLOAD_PATH" ]; then
    echo -e "${GREEN}✓${NC} Upload directory exists: $UPLOAD_PATH"
    if [ -w "$UPLOAD_PATH" ]; then
        echo -e "${GREEN}✓${NC} Upload directory is writable"
    else
        warn "Upload directory is not writable"
        echo "   Fix: chmod 755 '$UPLOAD_PATH'"
    fi
else
    warn "Upload directory not found: $UPLOAD_PATH"
    echo "   Note: This should match UPLOAD_VOLUME GitHub secret"
    echo "   Fix: mkdir -p '$UPLOAD_PATH' && chmod 755 '$UPLOAD_PATH'"
fi

if [ -d "$PROCESSED_PATH" ]; then
    echo -e "${GREEN}✓${NC} Processed directory exists: $PROCESSED_PATH"
    if [ -w "$PROCESSED_PATH" ]; then
        echo -e "${GREEN}✓${NC} Processed directory is writable"
    else
        warn "Processed directory is not writable"
        echo "   Fix: chmod 755 '$PROCESSED_PATH'"
    fi
else
    warn "Processed directory not found: $PROCESSED_PATH"
    echo "   Note: This should match PROCESSED_VOLUME GitHub secret"
    echo "   Fix: mkdir -p '$PROCESSED_PATH' && chmod 755 '$PROCESSED_PATH'"
fi

echo ""
echo "7. Checking Disk Space..."
echo "-----------------------------------"
if command -v df &> /dev/null; then
    # Check space on volume paths
    if [ -d "$UPLOAD_PATH" ]; then
        AVAILABLE=$(df -h "$UPLOAD_PATH" | tail -1 | awk '{print $4}')
        echo "   Available space: $AVAILABLE"
        USAGE=$(df "$UPLOAD_PATH" | tail -1 | awk '{print $5}' | sed 's/%//')
        if [ "$USAGE" -gt 90 ]; then
            warn "Disk usage is above 90%"
        else
            echo -e "${GREEN}✓${NC} Sufficient disk space"
        fi
    fi
fi

echo ""
echo "8. Checking Required Tools..."
echo "-----------------------------------"
for tool in curl git; do
    if command -v $tool &> /dev/null; then
        echo -e "${GREEN}✓${NC} $tool is installed"
    else
        echo -e "${RED}✗${NC} $tool is not installed"
        ERRORS=$((ERRORS + 1))
    fi
done

echo ""
echo "9. Checking Port Availability..."
echo "-----------------------------------"
if command -v netstat &> /dev/null || command -v ss &> /dev/null; then
    if ss -tuln 2>/dev/null | grep -q ":8081" || netstat -tuln 2>/dev/null | grep -q ":8081"; then
        warn "Port 8081 is already in use"
        echo "   This may prevent deployment"
    else
        echo -e "${GREEN}✓${NC} Port 8081 is available"
    fi
else
    warn "Cannot check port availability (netstat/ss not found)"
fi

echo ""
echo "=========================================="
echo "Verification Summary"
echo "=========================================="
if [ $ERRORS -eq 0 ] && [ $WARNINGS -eq 0 ]; then
    echo -e "${GREEN}✓ All checks passed!${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Verify GitHub Secrets are configured:"
    echo "   - DATABASE_URL"
    echo "   - DATABASE_SERVICE_ROLE_KEY"
    echo "   - UPLOAD_VOLUME"
    echo "   - PROCESSED_VOLUME"
    echo ""
    echo "2. Verify runner is online in GitHub:"
    echo "   Repository → Settings → Actions → Runners"
    echo ""
    echo "3. Push to main/master branch to trigger deployment"
    exit 0
elif [ $ERRORS -eq 0 ]; then
    echo -e "${YELLOW}⚠ Checks passed with $WARNINGS warning(s)${NC}"
    echo "Review warnings above and fix if needed"
    exit 0
else
    echo -e "${RED}✗ Found $ERRORS error(s) and $WARNINGS warning(s)${NC}"
    echo "Please fix the errors above before deployment"
    exit 1
fi

