#!/bin/bash
# Unified script for volume management, verification, and diagnostics
# Usage:
#   ./manage-volumes.sh [--verify|--fix|--diagnose]
#   Default: --verify

set -euo pipefail

# Find project root
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$SCRIPT_DIR/.."

find_project_dir() {
    if [ -f "$PROJECT_ROOT/docker-compose.yml" ]; then
        echo "$PROJECT_ROOT"
    elif [ -f "./docker-compose.yml" ]; then
        echo "$(pwd)"
    else
        CURRENT_DIR="$(pwd)"
        while [ "$CURRENT_DIR" != "/" ]; do
            if [ -f "$CURRENT_DIR/docker-compose.yml" ]; then
                echo "$CURRENT_DIR"
                return
            fi
            CURRENT_DIR="$(dirname "$CURRENT_DIR")"
        done
    fi
}

PROJECT_DIR="$(find_project_dir)"
if [ -n "$PROJECT_DIR" ] && [ -f "$PROJECT_DIR/docker-compose.yml" ]; then
    cd "$PROJECT_DIR"
fi

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Parse mode
MODE="${1:---verify}"
case "$MODE" in
    --verify|--fix|--diagnose)
        ;;
    *)
        echo "Usage: $0 [--verify|--fix|--diagnose]"
        echo "  --verify   : Verify volume mappings (default)"
        echo "  --fix      : Fix volume mount issues by recreating container"
        echo "  --diagnose : General container diagnostics"
        exit 1
        ;;
esac

# Find container
find_container() {
    SERVICE_NAME="image-service"
    if docker ps --format '{{.Names}}' | grep -q "$SERVICE_NAME"; then
        docker ps --format '{{.Names}}' | grep "$SERVICE_NAME" | head -1
    else
        docker ps --format '{{.Names}}' | grep -i image | head -1 || echo ""
    fi
}

CONTAINER_NAME="$(find_container)"
SERVICE_NAME="image-service"

# ============================================================================
# DIAGNOSE MODE
# ============================================================================
if [ "$MODE" = "--diagnose" ]; then
    echo "=========================================="
    echo "Container Diagnostics"
    echo "=========================================="
    echo ""
    
    echo "=== Container Status ==="
    docker compose -f docker-compose.yml -f docker-compose.prod.yml ps -a 2>/dev/null || docker ps -a
    echo ""
    
    if [ -n "$CONTAINER_NAME" ]; then
        echo "=== Recent Container Logs ==="
        docker compose -f docker-compose.yml -f docker-compose.prod.yml logs --tail=100 image-service 2>/dev/null || \
        docker logs --tail=100 "$CONTAINER_NAME" 2>/dev/null || echo "No logs available"
        echo ""
        
        echo "=== Container Exit Status ==="
        docker inspect "$CONTAINER_NAME" --format '{{.State.Status}} (ExitCode: {{.State.ExitCode}})' 2>/dev/null || echo "Cannot inspect"
        echo ""
    fi
    
    echo "=== Port 8081 Status ==="
    lsof -i :8081 2>/dev/null || ss -tuln 2>/dev/null | grep :8081 || echo "Port 8081 is not in use"
    echo ""
    
    echo "=== Health Check ==="
    curl -f http://localhost:8081/health 2>&1 || echo "Health check failed"
    echo ""
    
    echo "=== Environment Variables Check ==="
    docker compose -f docker-compose.yml -f docker-compose.prod.yml config 2>/dev/null | grep -A 20 "image-service:" | head -30 || echo "Cannot read compose config"
    echo ""
    
    echo "=== Volume Mounts Check ==="
    docker compose -f docker-compose.yml -f docker-compose.prod.yml config 2>/dev/null | grep -A 5 "volumes:" | head -10 || echo "Cannot read volume config"
    echo ""
    
    echo "=== Recent Docker Images ==="
    docker images | grep memories-image-service | head -5 || echo "No images found"
    echo ""
    
    echo "=== System Resources ==="
    df -h | grep -E "Filesystem|/media|/mnt" | head -5 || echo "No external mounts found"
    free -h 2>/dev/null || vm_stat | head -10 || echo "Cannot read memory info"
    echo ""

    echo "=== Caddy Status ==="
    if command -v caddy >/dev/null 2>&1; then
        caddy version 2>/dev/null || true
        if command -v systemctl >/dev/null 2>&1; then
            systemctl is-active --quiet caddy && echo "caddy service is active" || echo "caddy service is not active"
            journalctl -u caddy --since "10 minutes ago" --no-pager -n 50 2>/dev/null || echo "Cannot read caddy journal"
        else
            echo "systemctl not available; skipping caddy service status"
        fi

        if [ -r /etc/caddy/Caddyfile ]; then
            caddy validate --config /etc/caddy/Caddyfile 2>&1 || echo "Caddy config validation failed"
        else
            echo "No readable /etc/caddy/Caddyfile found"
        fi
    else
        echo "Caddy is not installed on this host"
    fi
    echo ""
    
    exit 0
fi

# ============================================================================
# VERIFY MODE (default)
# ============================================================================
if [ "$MODE" = "--verify" ]; then
    echo "=========================================="
    echo "Image Service Volume Mapping Verification"
    echo "=========================================="
    if [ -n "$PROJECT_DIR" ]; then
        echo "Project directory: $PROJECT_DIR"
    fi
    echo ""
    
    if [ -z "$CONTAINER_NAME" ]; then
        echo -e "${RED}✗${NC} Image service container is not running"
        echo "   Start it with: docker-compose up -d image-service"
        exit 1
    fi
    
    echo -e "${GREEN}✓${NC} Found container: $CONTAINER_NAME"
    echo ""
    
    echo "1. Container Status"
    echo "-----------------------------------"
    docker ps --filter "name=$CONTAINER_NAME" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
    echo ""
    
    echo "2. Environment Variables in Container"
    echo "-----------------------------------"
    UPLOAD_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv UPLOAD_DIR 2>/dev/null || echo "/app/uploads")
    PROCESSED_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv PROCESSED_DIR 2>/dev/null || echo "/app/processed")
    echo -e "${BLUE}UPLOAD_DIR:${NC} $UPLOAD_DIR_CONTAINER"
    echo -e "${BLUE}PROCESSED_DIR:${NC} $PROCESSED_DIR_CONTAINER"
    echo ""
    
    echo "3. Volume Mounts"
    echo "-----------------------------------"
    docker inspect "$CONTAINER_NAME" --format '{{range .Mounts}}{{printf "%-20s %s\n" .Source .Destination}}{{end}}' | while read -r line; do
        if echo "$line" | grep -qE "(upload|processed)"; then
            echo -e "${BLUE}$line${NC}"
        else
            echo "$line"
        fi
    done
    echo ""
    
    echo "4. Directories Inside Container"
    echo "-----------------------------------"
    echo -e "${BLUE}Checking $UPLOAD_DIR_CONTAINER:${NC}"
    if docker exec "$CONTAINER_NAME" test -d "$UPLOAD_DIR_CONTAINER" 2>/dev/null; then
        echo -e "${GREEN}✓${NC} Directory exists"
        FILE_COUNT=$(docker exec "$CONTAINER_NAME" find "$UPLOAD_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
        echo "   Files: $FILE_COUNT"
        docker exec "$CONTAINER_NAME" ls -lah "$UPLOAD_DIR_CONTAINER" 2>/dev/null | head -5 || echo "  (empty or permission denied)"
    else
        echo -e "${RED}✗${NC} Directory does not exist"
    fi
    echo ""
    
    echo -e "${BLUE}Checking $PROCESSED_DIR_CONTAINER:${NC}"
    if docker exec "$CONTAINER_NAME" test -d "$PROCESSED_DIR_CONTAINER" 2>/dev/null; then
        echo -e "${GREEN}✓${NC} Directory exists"
        FILE_COUNT=$(docker exec "$CONTAINER_NAME" find "$PROCESSED_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
        echo "   Files: $FILE_COUNT"
        docker exec "$CONTAINER_NAME" ls -lah "$PROCESSED_DIR_CONTAINER" 2>/dev/null | head -5 || echo "  (empty or permission denied)"
    else
        echo -e "${RED}✗${NC} Directory does not exist"
    fi
    echo ""
    
    echo "5. Host Volume Paths"
    echo "-----------------------------------"
    MOUNT_SOURCES=$(docker inspect "$CONTAINER_NAME" --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}' | grep -E "(upload|processed)" || true)
    
    if [ -z "$MOUNT_SOURCES" ]; then
        echo -e "${YELLOW}⚠${NC} No upload/processed mounts found in container"
        echo "   Checking docker-compose configuration..."
        COMPOSE_FILE="${PROJECT_DIR:-.}/docker-compose.yml"
        if [ -f "$COMPOSE_FILE" ]; then
            echo "   From docker-compose.yml:"
            grep -A 5 "volumes:" "$COMPOSE_FILE" | grep -E "(UPLOAD_VOLUME|PROCESSED_VOLUME|upload|processed)" || echo "   (no volume config found)"
        fi
        echo "   Environment variables:"
        echo "   UPLOAD_VOLUME=${UPLOAD_VOLUME:-not set}"
        echo "   PROCESSED_VOLUME=${PROCESSED_VOLUME:-not set}"
    else
        echo "Mounted host paths:"
        for MOUNT_SOURCE in $MOUNT_SOURCES; do
            echo -e "${BLUE}$MOUNT_SOURCE${NC}"
            if [ -d "$MOUNT_SOURCE" ]; then
                echo -e "  ${GREEN}✓${NC} Directory exists on host"
                if [ -w "$MOUNT_SOURCE" ]; then
                    echo -e "  ${GREEN}✓${NC} Writable"
                else
                    echo -e "  ${YELLOW}⚠${NC} Not writable"
                fi
                FILE_COUNT=$(find "$MOUNT_SOURCE" -type f 2>/dev/null | wc -l)
                echo "  Files: $FILE_COUNT"
                ls -lah "$MOUNT_SOURCE" 2>/dev/null | head -3 || echo "  (permission denied)"
            else
                echo -e "  ${RED}✗${NC} Directory does not exist on host"
            fi
            echo ""
        done
    fi
    echo ""
    
    echo "6. Testing Volume Mount (Write Test)"
    echo "-----------------------------------"
    TEST_FILE_NAME=".volume-mount-test-$(date +%s).txt"
    TEST_CONTENT="Volume mount test at $(date)"
    
    if docker exec "$CONTAINER_NAME" sh -c "echo '$TEST_CONTENT' > $PROCESSED_DIR_CONTAINER/$TEST_FILE_NAME" 2>/dev/null; then
        echo -e "${GREEN}✓${NC} Successfully wrote test file from container"
        FOUND_ON_HOST=false
        for MOUNT_SOURCE in $MOUNT_SOURCES; do
            if echo "$MOUNT_SOURCE" | grep -q "processed"; then
                if [ -f "$MOUNT_SOURCE/$TEST_FILE_NAME" ]; then
                    echo -e "${GREEN}✓${NC} Test file found on host at: $MOUNT_SOURCE/$TEST_FILE_NAME"
                    FOUND_ON_HOST=true
                    rm -f "$MOUNT_SOURCE/$TEST_FILE_NAME"
                    docker exec "$CONTAINER_NAME" rm -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE_NAME" 2>/dev/null || true
                    break
                fi
            fi
        done
        if [ "$FOUND_ON_HOST" = false ]; then
            echo -e "${RED}✗${NC} Test file NOT found on host - VOLUME MOUNT NOT WORKING"
            docker exec "$CONTAINER_NAME" rm -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE_NAME" 2>/dev/null || true
        fi
    else
        echo -e "${RED}✗${NC} Failed to write test file from container"
    fi
    echo ""
    
    echo "7. File Count Comparison"
    echo "-----------------------------------"
    CONTAINER_FILE_COUNT=$(docker exec "$CONTAINER_NAME" find "$PROCESSED_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
    echo "Files in container: $CONTAINER_FILE_COUNT"
    
    HOST_FILE_COUNT=0
    HOST_PROCESSED_PATH=""
    for MOUNT_SOURCE in $MOUNT_SOURCES; do
        if echo "$MOUNT_SOURCE" | grep -q "processed"; then
            HOST_FILE_COUNT=$(find "$MOUNT_SOURCE" -type f 2>/dev/null | wc -l)
            HOST_PROCESSED_PATH="$MOUNT_SOURCE"
            echo "Files on host ($MOUNT_SOURCE): $HOST_FILE_COUNT"
            if [ "$CONTAINER_FILE_COUNT" -ne "$HOST_FILE_COUNT" ]; then
                echo -e "${YELLOW}⚠${NC} File count mismatch"
            fi
        fi
    done
    echo ""
    
    echo "=========================================="
    echo "Summary"
    echo "=========================================="
    if [ -n "$HOST_PROCESSED_PATH" ] && [ "$CONTAINER_FILE_COUNT" -ne "$HOST_FILE_COUNT" ] 2>/dev/null; then
        echo -e "${RED}Volume mount is NOT working correctly${NC}"
        echo ""
        echo "SOLUTION: Run with --fix to recreate container"
        echo "  $0 --fix"
    elif [ -z "$HOST_PROCESSED_PATH" ]; then
        echo -e "${YELLOW}⚠${NC} Could not determine host processed path"
    else
        echo -e "${GREEN}Volume mount appears to be working${NC}"
    fi
    echo ""
    exit 0
fi

# ============================================================================
# FIX MODE
# ============================================================================
if [ "$MODE" != "--fix" ]; then
    exit 0
fi

echo "=========================================="
echo "Fixing Image Service Volume Mount"
echo "=========================================="
echo "Project directory: ${PROJECT_DIR:-$(pwd)}"
echo ""

if [ -z "$CONTAINER_NAME" ]; then
    echo -e "${RED}✗${NC} Image service container is not running"
    echo "   Starting container first..."
    docker-compose up -d image-service 2>/dev/null || {
        echo -e "${RED}✗${NC} Failed to start container"
        exit 1
    }
    sleep 3
    CONTAINER_NAME="$(find_container)"
    if [ -z "$CONTAINER_NAME" ]; then
        echo -e "${RED}✗${NC} Container still not running"
        exit 1
    fi
fi

PROCESSED_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv PROCESSED_DIR 2>/dev/null || echo "/app/processed")
UPLOAD_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv UPLOAD_DIR 2>/dev/null || echo "/app/uploads")

MOUNT_INFO=$(docker inspect "$CONTAINER_NAME" --format '{{range .Mounts}}{{.Source}}|{{.Destination}}{{"\n"}}{{end}}')
HOST_PROCESSED_PATH=$(echo "$MOUNT_INFO" | grep -E "\|/app/processed" | head -1 | cut -d'|' -f1)
HOST_UPLOAD_PATH=$(echo "$MOUNT_INFO" | grep -E "\|/app/upload" | head -1 | cut -d'|' -f1)

if [ -z "$HOST_PROCESSED_PATH" ] || [ -z "$HOST_UPLOAD_PATH" ]; then
    echo -e "${RED}✗${NC} Could not determine host mount paths"
    echo "   Run with --verify first to diagnose"
    exit 1
fi

echo "Container: $CONTAINER_NAME"
echo "Container processed dir: $PROCESSED_DIR_CONTAINER"
echo "Host processed dir: $HOST_PROCESSED_PATH"
echo ""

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
    fi
fi

echo ""
echo "Stopping and removing container..."
docker-compose stop image-service 2>/dev/null || docker stop "$CONTAINER_NAME" 2>/dev/null || true
docker-compose rm -f image-service 2>/dev/null || docker rm -f "$CONTAINER_NAME" 2>/dev/null || true

echo -e "${GREEN}✓${NC} Container stopped and removed"
echo ""

echo "Verifying host directories exist and are writable..."
mkdir -p "$HOST_PROCESSED_PATH" "$HOST_UPLOAD_PATH"
chmod 755 "$HOST_PROCESSED_PATH" "$HOST_UPLOAD_PATH" 2>/dev/null || true

if [ -w "$HOST_PROCESSED_PATH" ] && [ -w "$HOST_UPLOAD_PATH" ]; then
    echo -e "${GREEN}✓${NC} Host directories are writable"
else
    echo -e "${YELLOW}⚠${NC} Host directories may not be writable"
fi
echo ""

echo "Recreating container with volume mounts..."
if [ -f "${PROJECT_DIR:-.}/docker-compose.yml" ]; then
    cd "${PROJECT_DIR:-.}"
    docker-compose up -d image-service
else
    echo -e "${RED}✗${NC} docker-compose.yml not found"
    exit 1
fi

echo ""
echo "Waiting for container to start..."
sleep 3

NEW_CONTAINER="$(find_container)"
if [ -z "$NEW_CONTAINER" ]; then
    echo -e "${RED}✗${NC} Container did not start"
    echo "   Check logs: docker-compose logs image-service"
    exit 1
fi

echo -e "${GREEN}✓${NC} Container started: $NEW_CONTAINER"
echo ""

echo "Verifying volume mount..."
sleep 2

TEST_FILE=".mount-test-$(date +%s).txt"
if docker exec "$NEW_CONTAINER" sh -c "echo 'test' > $PROCESSED_DIR_CONTAINER/$TEST_FILE" 2>/dev/null; then
    if [ -f "$HOST_PROCESSED_PATH/$TEST_FILE" ]; then
        echo -e "${GREEN}✓${NC} Volume mount is working!"
        rm -f "$HOST_PROCESSED_PATH/$TEST_FILE"
        docker exec "$NEW_CONTAINER" rm -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE" 2>/dev/null || true
    else
        echo -e "${RED}✗${NC} Volume mount still not working"
    fi
else
    echo -e "${YELLOW}⚠${NC} Could not test write"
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
fi

echo ""
echo "=========================================="
echo "Done"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Test image service: curl http://localhost:8081/health"
echo "2. Verify a processed image is accessible"
echo "3. If issues persist, run: $0 --verify"
echo ""
