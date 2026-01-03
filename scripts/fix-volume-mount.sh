#!/bin/bash
# DEPRECATED: This script has been merged into manage-volumes.sh
# Redirecting to: ./scripts/manage-volumes.sh --fix
# This script is kept for backward compatibility

exec "$(dirname "$0")/manage-volumes.sh" --fix "$@"

# Find project root (directory containing docker-compose.yml)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$SCRIPT_DIR/.."

# Try to find docker-compose.yml
if [ -f "$PROJECT_ROOT/docker-compose.yml" ]; then
    PROJECT_DIR="$PROJECT_ROOT"
elif [ -f "./docker-compose.yml" ]; then
    PROJECT_DIR="$(pwd)"
else
    # Search parent directories
    CURRENT_DIR="$(pwd)"
    while [ "$CURRENT_DIR" != "/" ]; do
        if [ -f "$CURRENT_DIR/docker-compose.yml" ]; then
            PROJECT_DIR="$CURRENT_DIR"
            break
        fi
        CURRENT_DIR="$(dirname "$CURRENT_DIR")"
    done
fi

if [ -z "$PROJECT_DIR" ] || [ ! -f "$PROJECT_DIR/docker-compose.yml" ]; then
    echo "Error: Could not find docker-compose.yml"
    echo "Please run this script from the project root or specify PROJECT_DIR"
    exit 1
fi

# Change to project directory
cd "$PROJECT_DIR"

echo "=========================================="
echo "Fixing Image Service Volume Mount"
echo "=========================================="
echo "Project directory: $PROJECT_DIR"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

CONTAINER_NAME="memories-image-service-1"
SERVICE_NAME="image-service"

# Find container
if ! docker ps --format '{{.Names}}' | grep -q "$SERVICE_NAME"; then
    CONTAINER_NAME=$(docker ps --format '{{.Names}}' | grep -i image | head -1 || echo "")
    if [ -z "$CONTAINER_NAME" ]; then
        echo -e "${RED}✗${NC} Image service container is not running"
        exit 1
    fi
else
    CONTAINER_NAME=$(docker ps --format '{{.Names}}' | grep "$SERVICE_NAME" | head -1)
fi

PROCESSED_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv PROCESSED_DIR 2>/dev/null || echo "/app/processed")
UPLOAD_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv UPLOAD_DIR 2>/dev/null || echo "/app/uploads")

# Get host paths from container mounts
MOUNT_INFO=$(docker inspect "$CONTAINER_NAME" --format '{{range .Mounts}}{{.Source}}|{{.Destination}}{{"\n"}}{{end}}')
HOST_PROCESSED_PATH=$(echo "$MOUNT_INFO" | grep -E "\|/app/processed" | head -1 | cut -d'|' -f1)
HOST_UPLOAD_PATH=$(echo "$MOUNT_INFO" | grep -E "\|/app/upload" | head -1 | cut -d'|' -f1)

if [ -z "$HOST_PROCESSED_PATH" ] || [ -z "$HOST_UPLOAD_PATH" ]; then
    echo -e "${RED}✗${NC} Could not determine host mount paths"
    echo "   Run verify-volume-mapping.sh first to diagnose"
    exit 1
fi

echo "Container: $CONTAINER_NAME"
echo "Container processed dir: $PROCESSED_DIR_CONTAINER"
echo "Host processed dir: $HOST_PROCESSED_PATH"
echo ""

# Check if container has files that aren't on host
CONTAINER_FILES=$(docker exec "$CONTAINER_NAME" find "$PROCESSED_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
HOST_FILES=$(find "$HOST_PROCESSED_PATH" -type f 2>/dev/null | wc -l)

echo "Files in container: $CONTAINER_FILES"
echo "Files on host: $HOST_FILES"
echo ""

if [ "$CONTAINER_FILES" -gt 0 ] && [ "$CONTAINER_FILES" -ne "$HOST_FILES" ]; then
    echo -e "${YELLOW}⚠${NC} Container has files that may not be on host"
    echo "   Do you want to backup container files before recreating? (y/n)"
    read -r BACKUP_CHOICE
    
    if [ "$BACKUP_CHOICE" = "y" ] || [ "$BACKUP_CHOICE" = "Y" ]; then
        BACKUP_DIR="/tmp/container-backup-$(date +%s)"
        echo "Backing up container files to $BACKUP_DIR..."
        mkdir -p "$BACKUP_DIR/processed" "$BACKUP_DIR/uploads"
        
        docker cp "$CONTAINER_NAME:$PROCESSED_DIR_CONTAINER" "$BACKUP_DIR/processed" 2>/dev/null || true
        docker cp "$CONTAINER_NAME:$UPLOAD_DIR_CONTAINER" "$BACKUP_DIR/uploads" 2>/dev/null || true
        
        echo -e "${GREEN}✓${NC} Backup created at $BACKUP_DIR"
        echo "   You can restore with: cp -r $BACKUP_DIR/* $HOST_PROCESSED_PATH/"
    fi
fi

echo ""
echo "Stopping and removing container..."
docker-compose stop image-service 2>/dev/null || docker stop "$CONTAINER_NAME" 2>/dev/null || true
docker-compose rm -f image-service 2>/dev/null || docker rm -f "$CONTAINER_NAME" 2>/dev/null || true

echo -e "${GREEN}✓${NC} Container stopped and removed"
echo ""

echo "Verifying host directories exist and are writable..."
if [ ! -d "$HOST_PROCESSED_PATH" ]; then
    echo "Creating $HOST_PROCESSED_PATH..."
    mkdir -p "$HOST_PROCESSED_PATH"
    chmod 755 "$HOST_PROCESSED_PATH"
fi

if [ ! -d "$HOST_UPLOAD_PATH" ]; then
    echo "Creating $HOST_UPLOAD_PATH..."
    mkdir -p "$HOST_UPLOAD_PATH"
    chmod 755 "$HOST_UPLOAD_PATH"
fi

if [ -w "$HOST_PROCESSED_PATH" ] && [ -w "$HOST_UPLOAD_PATH" ]; then
    echo -e "${GREEN}✓${NC} Host directories are writable"
else
    echo -e "${YELLOW}⚠${NC} Host directories may not be writable"
    echo "   Fix with: chmod 755 $HOST_PROCESSED_PATH $HOST_UPLOAD_PATH"
fi
echo ""

echo "Recreating container with volume mounts..."
if [ -f "$PROJECT_DIR/docker-compose.yml" ]; then
    cd "$PROJECT_DIR"
    docker-compose up -d image-service
else
    echo -e "${RED}✗${NC} docker-compose.yml not found in $PROJECT_DIR"
    echo "   Recreate container manually with proper volume mounts"
    exit 1
fi

echo ""
echo "Waiting for container to start..."
sleep 3

# Verify new container
NEW_CONTAINER=$(docker ps --format '{{.Names}}' | grep "$SERVICE_NAME" | head -1)
if [ -z "$NEW_CONTAINER" ]; then
    echo -e "${RED}✗${NC} Container did not start"
    echo "   Check logs: docker-compose logs image-service"
    exit 1
fi

echo -e "${GREEN}✓${NC} Container started: $NEW_CONTAINER"
echo ""

echo "Verifying volume mount..."
sleep 2

# Test write
TEST_FILE=".mount-test-$(date +%s).txt"
if docker exec "$NEW_CONTAINER" sh -c "echo 'test' > $PROCESSED_DIR_CONTAINER/$TEST_FILE" 2>/dev/null; then
    if [ -f "$HOST_PROCESSED_PATH/$TEST_FILE" ]; then
        echo -e "${GREEN}✓${NC} Volume mount is working!"
        rm -f "$HOST_PROCESSED_PATH/$TEST_FILE"
        docker exec "$NEW_CONTAINER" rm -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE" 2>/dev/null || true
    else
        echo -e "${RED}✗${NC} Volume mount still not working"
        echo "   File written in container but not visible on host"
    fi
else
    echo -e "${YELLOW}⚠${NC} Could not test write (may be permission issue)"
fi

echo ""
echo "Checking file counts..."
NEW_CONTAINER_FILES=$(docker exec "$NEW_CONTAINER" find "$PROCESSED_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
NEW_HOST_FILES=$(find "$HOST_PROCESSED_PATH" -type f 2>/dev/null | wc -l)

echo "Files in new container: $NEW_CONTAINER_FILES"
echo "Files on host: $NEW_HOST_FILES"

if [ "$NEW_CONTAINER_FILES" -eq "$NEW_HOST_FILES" ]; then
    echo -e "${GREEN}✓${NC} File counts match - volume mount is working!"
else
    echo -e "${YELLOW}⚠${NC} File counts don't match"
    echo "   Run verify-volume-mapping.sh for detailed diagnosis"
fi

echo ""
echo "=========================================="
echo "Done"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Test image service: curl http://localhost:8081/health"
echo "2. Verify a processed image is accessible"
echo "3. If issues persist, run: ./scripts/verify-volume-mapping.sh"
echo ""

