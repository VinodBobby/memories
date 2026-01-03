#!/bin/bash
# DEPRECATED: This script has been merged into manage-volumes.sh
# Redirecting to: ./scripts/manage-volumes.sh --verify
# This script is kept for backward compatibility

exec "$(dirname "$0")/manage-volumes.sh" --verify "$@"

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

# Change to project directory if found
if [ -n "$PROJECT_DIR" ] && [ -f "$PROJECT_DIR/docker-compose.yml" ]; then
    cd "$PROJECT_DIR"
fi

echo "=========================================="
echo "Image Service Volume Mapping Verification"
echo "=========================================="
if [ -n "$PROJECT_DIR" ]; then
    echo "Project directory: $PROJECT_DIR"
fi
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

CONTAINER_NAME="memories-image-service-1"
SERVICE_NAME="image-service"

# Try to find the container name
if ! docker ps --format '{{.Names}}' | grep -q "$SERVICE_NAME"; then
    # Try alternative naming
    CONTAINER_NAME=$(docker ps --format '{{.Names}}' | grep -i image | head -1 || echo "")
    if [ -z "$CONTAINER_NAME" ]; then
        echo -e "${RED}✗${NC} Image service container is not running"
        echo "   Start it with: docker-compose up -d image-service"
        exit 1
    fi
else
    CONTAINER_NAME=$(docker ps --format '{{.Names}}' | grep "$SERVICE_NAME" | head -1)
fi

echo -e "${GREEN}✓${NC} Found container: $CONTAINER_NAME"
echo ""

echo "1. Container Status"
echo "-----------------------------------"
docker ps --filter "name=$CONTAINER_NAME" --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
echo ""

echo "2. Environment Variables in Container"
echo "-----------------------------------"
echo -e "${BLUE}UPLOAD_DIR:${NC}"
docker exec "$CONTAINER_NAME" printenv UPLOAD_DIR || echo "  Not set (defaults to /app/uploads)"
echo -e "${BLUE}PROCESSED_DIR:${NC}"
docker exec "$CONTAINER_NAME" printenv PROCESSED_DIR || echo "  Not set (defaults to /app/processed)"
echo ""

echo "3. Volume Mounts"
echo "-----------------------------------"
echo "Inspecting container mounts..."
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
UPLOAD_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv UPLOAD_DIR 2>/dev/null || echo "/app/uploads")
PROCESSED_DIR_CONTAINER=$(docker exec "$CONTAINER_NAME" printenv PROCESSED_DIR 2>/dev/null || echo "/app/processed")

echo -e "${BLUE}Checking $UPLOAD_DIR_CONTAINER:${NC}"
if docker exec "$CONTAINER_NAME" test -d "$UPLOAD_DIR_CONTAINER" 2>/dev/null; then
    echo -e "${GREEN}✓${NC} Directory exists"
    FILE_COUNT=$(docker exec "$CONTAINER_NAME" find "$UPLOAD_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
    echo "   Files: $FILE_COUNT"
    docker exec "$CONTAINER_NAME" ls -lah "$UPLOAD_DIR_CONTAINER" 2>/dev/null | head -10 || echo "  (empty or permission denied)"
else
    echo -e "${RED}✗${NC} Directory does not exist"
fi
echo ""

echo -e "${BLUE}Checking $PROCESSED_DIR_CONTAINER:${NC}"
if docker exec "$CONTAINER_NAME" test -d "$PROCESSED_DIR_CONTAINER" 2>/dev/null; then
    echo -e "${GREEN}✓${NC} Directory exists"
    FILE_COUNT=$(docker exec "$CONTAINER_NAME" find "$PROCESSED_DIR_CONTAINER" -type f 2>/dev/null | wc -l)
    echo "   Files: $FILE_COUNT"
    docker exec "$CONTAINER_NAME" ls -lah "$PROCESSED_DIR_CONTAINER" 2>/dev/null | head -10 || echo "  (empty or permission denied)"
else
    echo -e "${RED}✗${NC} Directory does not exist"
fi
echo ""

echo "5. Host Volume Paths"
echo "-----------------------------------"
# Get actual mount sources from container
MOUNT_SOURCES=$(docker inspect "$CONTAINER_NAME" --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}' | grep -E "(upload|processed)" || true)

if [ -z "$MOUNT_SOURCES" ]; then
    echo -e "${YELLOW}⚠${NC} No upload/processed mounts found in container"
    echo "   Checking docker-compose configuration..."
    
    # Try to read from docker-compose
    COMPOSE_FILE="${PROJECT_DIR:-.}/docker-compose.yml"
    if [ -f "$COMPOSE_FILE" ]; then
        echo "   From docker-compose.yml:"
        grep -A 5 "volumes:" "$COMPOSE_FILE" | grep -E "(UPLOAD_VOLUME|PROCESSED_VOLUME|upload|processed)" || echo "   (no volume config found)"
    fi
    
    # Check environment variables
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
            ls -lah "$MOUNT_SOURCE" 2>/dev/null | head -5 || echo "  (permission denied)"
        else
            echo -e "  ${RED}✗${NC} Directory does not exist on host"
            echo "  Create with: mkdir -p '$MOUNT_SOURCE' && chmod 755 '$MOUNT_SOURCE'"
        fi
        echo ""
    done
fi

echo "6. Checking Specific File"
echo "-----------------------------------"
TEST_FILE="ad53ab93-a176-4e7a-a219-214dcace75d3-convertibles_body.webp"
echo "Looking for: $TEST_FILE"
echo ""

# Check in container
if docker exec "$CONTAINER_NAME" test -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE" 2>/dev/null; then
    echo -e "${GREEN}✓${NC} File found in container at: $PROCESSED_DIR_CONTAINER/$TEST_FILE"
    docker exec "$CONTAINER_NAME" ls -lh "$PROCESSED_DIR_CONTAINER/$TEST_FILE" 2>/dev/null
else
    echo -e "${RED}✗${NC} File NOT found in container at: $PROCESSED_DIR_CONTAINER/$TEST_FILE"
fi
echo ""

# Check on host if we know the mount path
if [ -n "$MOUNT_SOURCES" ]; then
    for MOUNT_SOURCE in $MOUNT_SOURCES; do
        if echo "$MOUNT_SOURCE" | grep -q "processed"; then
            if [ -f "$MOUNT_SOURCE/$TEST_FILE" ]; then
                echo -e "${GREEN}✓${NC} File found on host at: $MOUNT_SOURCE/$TEST_FILE"
                ls -lh "$MOUNT_SOURCE/$TEST_FILE"
            else
                echo -e "${RED}✗${NC} File NOT found on host at: $MOUNT_SOURCE/$TEST_FILE"
                echo "   Searching for similar files..."
                find "$MOUNT_SOURCE" -name "*${TEST_FILE:0:36}*" 2>/dev/null | head -5 || echo "   (no similar files found)"
            fi
        fi
    done
fi
echo ""

echo "7. Docker Compose Configuration"
echo "-----------------------------------"
COMPOSE_FILE="${PROJECT_DIR:-.}/docker-compose.yml"
if [ -f "$COMPOSE_FILE" ]; then
    echo "Volume configuration from docker-compose.yml:"
    grep -A 10 "image-service:" "$COMPOSE_FILE" | grep -A 5 "volumes:" | head -5
    echo ""
    
    PROD_COMPOSE_FILE="${PROJECT_DIR:-.}/docker-compose.prod.yml"
    if [ -f "$PROD_COMPOSE_FILE" ]; then
        echo "Production overrides from docker-compose.prod.yml:"
        cat "$PROD_COMPOSE_FILE"
    fi
else
    echo -e "${YELLOW}⚠${NC} docker-compose.yml not found"
    echo "   Searched in: ${PROJECT_DIR:-$(pwd)}"
fi
echo ""

echo "8. Resolved Paths"
echo "-----------------------------------"
echo "Container resolves PROCESSED_DIR to:"
docker exec "$CONTAINER_NAME" node -e "console.log(require('path').resolve(process.env.PROCESSED_DIR || '/app/processed'))" 2>/dev/null || echo "  (cannot resolve)"
echo ""

echo "9. Testing File Access"
echo "-----------------------------------"
echo "Attempting to list files matching pattern..."
docker exec "$CONTAINER_NAME" find "$PROCESSED_DIR_CONTAINER" -name "*50063df1*" -type f 2>/dev/null | head -5 || echo "  (no files found or permission denied)"
echo ""

echo "10. Volume Mount Type and Status"
echo "-----------------------------------"
echo "Checking mount details..."
ALL_MOUNTS=$(docker inspect "$CONTAINER_NAME" --format '{{range .Mounts}}{{printf "Type: %s\nSource: %s\nDestination: %s\nRW: %v\n\n" .Type .Source .Destination .RW}}{{end}}')
echo "$ALL_MOUNTS" | grep -E "(upload|processed)" || echo "$ALL_MOUNTS"
echo ""

echo "11. Testing Volume Mount (Write Test)"
echo "-----------------------------------"
TEST_FILE_NAME=".volume-mount-test-$(date +%s).txt"
TEST_CONTENT="Volume mount test at $(date)"

# Try to write from container
if docker exec "$CONTAINER_NAME" sh -c "echo '$TEST_CONTENT' > $PROCESSED_DIR_CONTAINER/$TEST_FILE_NAME" 2>/dev/null; then
    echo -e "${GREEN}✓${NC} Successfully wrote test file from container"
    
    # Check if it appears on host
    FOUND_ON_HOST=false
    for MOUNT_SOURCE in $MOUNT_SOURCES; do
        if echo "$MOUNT_SOURCE" | grep -q "processed"; then
            if [ -f "$MOUNT_SOURCE/$TEST_FILE_NAME" ]; then
                echo -e "${GREEN}✓${NC} Test file found on host at: $MOUNT_SOURCE/$TEST_FILE_NAME"
                echo "   Content: $(cat "$MOUNT_SOURCE/$TEST_FILE_NAME" 2>/dev/null || echo 'cannot read')"
                FOUND_ON_HOST=true
                # Clean up
                rm -f "$MOUNT_SOURCE/$TEST_FILE_NAME"
                docker exec "$CONTAINER_NAME" rm -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE_NAME" 2>/dev/null || true
                break
            fi
        fi
    done
    
    if [ "$FOUND_ON_HOST" = false ]; then
        echo -e "${RED}✗${NC} Test file NOT found on host - VOLUME MOUNT NOT WORKING"
        echo "   The container can write, but files don't appear on host"
        echo "   This indicates the volume mount is not active"
        # Clean up
        docker exec "$CONTAINER_NAME" rm -f "$PROCESSED_DIR_CONTAINER/$TEST_FILE_NAME" 2>/dev/null || true
    fi
else
    echo -e "${RED}✗${NC} Failed to write test file from container"
    echo "   Check container permissions"
fi
echo ""

echo "12. File Count Comparison"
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
            echo -e "${YELLOW}⚠${NC} File count mismatch - volume mount may not be working correctly"
            echo "   Container: $CONTAINER_FILE_COUNT files"
            echo "   Host: $HOST_FILE_COUNT files"
        fi
    fi
done
echo ""

echo "=========================================="
echo "Summary"
echo "=========================================="
echo ""
echo "DIAGNOSIS:"
if [ -n "$HOST_PROCESSED_PATH" ] && [ "$CONTAINER_FILE_COUNT" -ne "$HOST_FILE_COUNT" ] 2>/dev/null; then
    echo -e "${RED}Volume mount is NOT working correctly${NC}"
    echo ""
    echo "The container and host show different file counts, which means:"
    echo "1. The volume mount may not be active"
    echo "2. Files may be in the container's filesystem layer, not the mounted volume"
    echo "3. The container may need to be recreated with the volume mount"
    echo ""
    echo "SOLUTION:"
    echo "1. Stop and remove the container:"
    echo "   docker-compose down image-service"
    echo ""
    echo "2. Verify volume paths in docker-compose.yml match:"
    echo "   $HOST_PROCESSED_PATH:/app/processed"
    echo ""
    echo "3. Recreate the container:"
    echo "   docker-compose up -d image-service"
    echo ""
    echo "4. If files are in the container but not on host, you may need to:"
    echo "   - Copy files from container to host before recreating:"
    echo "     docker cp $CONTAINER_NAME:$PROCESSED_DIR_CONTAINER /tmp/container-processed"
    echo "   - Then copy to host volume:"
    echo "     cp -r /tmp/container-processed/* $HOST_PROCESSED_PATH/"
    echo ""
elif [ -z "$HOST_PROCESSED_PATH" ]; then
    echo -e "${YELLOW}⚠${NC} Could not determine host processed path"
    echo "   Check volume mounts manually"
else
    echo -e "${GREEN}Volume mount appears to be working${NC}"
    echo ""
    echo "If files are still missing:"
    echo "1. Verify UPLOAD_VOLUME and PROCESSED_VOLUME environment variables"
    echo "2. Check that host directories exist and are writable"
    echo "3. Ensure docker-compose.yml volume mappings are correct"
    echo "4. Restart container: docker-compose restart image-service"
fi
echo ""
echo "To fix volume mapping:"
echo "1. Set environment variables:"
echo "   export UPLOAD_VOLUME=/path/to/uploads"
echo "   export PROCESSED_VOLUME=/path/to/processed"
echo "2. Create directories:"
echo "   mkdir -p \$UPLOAD_VOLUME \$PROCESSED_VOLUME"
echo "   chmod 755 \$UPLOAD_VOLUME \$PROCESSED_VOLUME"
echo "3. Recreate container: docker-compose down image-service && docker-compose up -d image-service"
echo ""

