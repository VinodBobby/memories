#!/bin/bash
# DEPRECATED: This script has been merged into manage-volumes.sh
# Redirecting to: ./scripts/manage-volumes.sh --diagnose
# This script is kept for backward compatibility

exec "$(dirname "$0")/manage-volumes.sh" --diagnose "$@"

echo "=== Container Status ==="
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps -a

echo ""
echo "=== Recent Container Logs ==="
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs --tail=100 image-service || echo "No logs available"

echo ""
echo "=== Container Exit Status ==="
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps -a --format "table {{.Name}}\t{{.Status}}\t{{.ExitCode}}"

echo ""
echo "=== Docker Events (Last 50) ==="
docker events --since 10m --until now --filter container=memories-image-service-1 2>/dev/null | tail -50 || echo "No recent events"

echo ""
echo "=== Port 8081 Status ==="
lsof -i :8081 || echo "Port 8081 is not in use"

echo ""
echo "=== Health Check ==="
curl -f http://localhost:8081/health 2>&1 || echo "Health check failed"

echo ""
echo "=== Environment Variables Check ==="
docker compose -f docker-compose.yml -f docker-compose.prod.yml config | grep -A 20 "image-service:" | head -30

echo ""
echo "=== Volume Mounts Check ==="
docker compose -f docker-compose.yml -f docker-compose.prod.yml config | grep -A 5 "volumes:" | head -10

echo ""
echo "=== Recent Docker Images ==="
docker images | grep memories-image-service | head -5

echo ""
echo "=== System Resources ==="
df -h | grep -E "Filesystem|/media/usbdrive" || echo "USB drive not mounted"
free -h 2>/dev/null || vm_stat | head -10

