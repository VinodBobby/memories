#!/bin/bash
# Safe startup script for dev:all that ensures ports are free

# Don't exit on error - we'll handle errors explicitly
set +e

echo "🔍 Checking ports..."

# Function to check if port is free
check_port() {
  local port=$1
  local pid=$(lsof -ti:$port 2>/dev/null || true)
  if [ -n "$pid" ] && [ "$pid" != "" ]; then
    echo "⚠️  Port $port is in use (PID: $pid), freeing..."
    kill -9 $pid 2>/dev/null || true
    # Wait for port to be released
    for i in {1..5}; do
      sleep 1
      local still_in_use=$(lsof -ti:$port 2>/dev/null || true)
      if [ -z "$still_in_use" ]; then
        break
      fi
    done
  fi
}

# Free ports if needed
check_port 8080
check_port 8081

# Final check and wait for ports to be fully released
echo "⏳ Verifying ports are free..."
for i in {1..10}; do
  PORT_8080_IN_USE=$(lsof -ti:8080 2>/dev/null || true)
  PORT_8081_IN_USE=$(lsof -ti:8081 2>/dev/null || true)
  
  if [ -z "$PORT_8080_IN_USE" ] && [ -z "$PORT_8081_IN_USE" ]; then
    break
  fi
  
  if [ -n "$PORT_8080_IN_USE" ] && [ "$PORT_8080_IN_USE" != "" ]; then
    echo "   Port 8080 still in use (PID: $PORT_8080_IN_USE), killing..."
    kill -9 $PORT_8080_IN_USE 2>/dev/null || true
  fi
  
  if [ -n "$PORT_8081_IN_USE" ] && [ "$PORT_8081_IN_USE" != "" ]; then
    echo "   Port 8081 still in use (PID: $PORT_8081_IN_USE), killing..."
    kill -9 $PORT_8081_IN_USE 2>/dev/null || true
  fi
  
  sleep 1
done

# Final verification
PORT_8080_IN_USE=$(lsof -ti:8080 2>/dev/null || true)
PORT_8081_IN_USE=$(lsof -ti:8081 2>/dev/null || true)

if [ -n "$PORT_8080_IN_USE" ] && [ "$PORT_8080_IN_USE" != "" ]; then
  echo "❌ Port 8080 still in use after cleanup (PID: $PORT_8080_IN_USE)"
  echo "   Please run: pnpm kill:ports"
  exit 1
fi

if [ -n "$PORT_8081_IN_USE" ] && [ "$PORT_8081_IN_USE" != "" ]; then
  echo "❌ Port 8081 still in use after cleanup (PID: $PORT_8081_IN_USE)"
  echo "   Please run: pnpm kill:ports"
  exit 1
fi

echo "✓ Ports 8080 and 8081 are free"
echo ""
echo "🚀 Starting services..."
echo ""

# Trap to cleanup on exit
cleanup() {
  echo ""
  echo "🛑 Stopping services..."
  kill $IMAGE_SERVICE_PID $APP_PID 2>/dev/null || true
  wait $IMAGE_SERVICE_PID $APP_PID 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# Start image service in background
echo "📸 Starting image service on port 8081..."
cd "$(dirname "$0")/.."
# Run in background but keep output visible in console
# Use tee to show logs in console AND save to file
(pnpm --filter image-service dev 2>&1 | tee /tmp/image-service.log) &
IMAGE_SERVICE_PID=$!

# Wait for image service to bind to port and pass health check
echo "⏳ Waiting for image service to start..."
IMAGE_SERVICE_READY=false
for i in {1..20}; do
  sleep 1
  if lsof -ti:8081 >/dev/null 2>&1; then
    # Try health check
    HEALTH_RESPONSE=$(curl -s -w "\n%{http_code}" http://localhost:8081/health 2>/dev/null)
    HTTP_CODE=$(echo "$HEALTH_RESPONSE" | tail -1)
    if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "503" ]; then
      # Health endpoint is responding (503 is ok, means service is up but checks failed)
      echo "✓ Image service started and ready (PID: $IMAGE_SERVICE_PID, HTTP: $HTTP_CODE)"
      IMAGE_SERVICE_READY=true
      break
    fi
  fi
  if [ $i -eq 20 ]; then
    echo "⚠️  Image service may not have started properly after 20 seconds"
    echo "   Checking logs in /tmp/image-service.log"
    echo "   Last few lines:"
    tail -10 /tmp/image-service.log 2>/dev/null || echo "   No log file found"
  fi
done

# Start Next.js app
echo ""
echo "⚡ Starting Next.js app on port 8080..."

# Double-check port is free right before starting
PORT_CHECK=$(lsof -ti:8080 2>/dev/null || true)
if [ -n "$PORT_CHECK" ] && [ "$PORT_CHECK" != "" ]; then
  echo "⚠️  Port 8080 is in use right before starting Next.js (PID: $PORT_CHECK)!"
  echo "   Killing process on port 8080..."
  kill -9 $PORT_CHECK 2>/dev/null || true
  sleep 2
fi

# Check one more time that port is free
FINAL_CHECK=$(lsof -ti:8080 2>/dev/null || true)
if [ -n "$FINAL_CHECK" ] && [ "$FINAL_CHECK" != "" ]; then
  echo "❌ Port 8080 is STILL in use (PID: $FINAL_CHECK) after cleanup!"
  echo "   This shouldn't happen. Please run: pnpm kill:ports"
  echo "   Then check: lsof -i:8080"
  exit 1
fi

echo "   Port 8080 confirmed free, starting Next.js..."
# Run in background but keep output visible in console
# Use tee to show logs in console AND save to file
(pnpm --filter app dev 2>&1 | tee /tmp/nextjs-app.log) &
APP_PID=$!

# Give Next.js a moment to start
sleep 2

# Verify the process started
if ! kill -0 $APP_PID 2>/dev/null; then
  echo "❌ Next.js process failed to start!"
  echo "   Check logs: tail -20 /tmp/nextjs-app.log"
  exit 1
fi

# Wait for Next.js to bind to port and pass health check
echo "⏳ Waiting for Next.js to start..."
NEXTJS_READY=false
for i in {1..60}; do
  sleep 1
  
  # Check if port is listening
  if lsof -ti:8080 >/dev/null 2>&1; then
    # Next.js is listening, now check if it's ready to serve requests
    # First check if the server responds at all
    if curl -s -f http://localhost:8080 >/dev/null 2>&1; then
      # Server is responding, try health check
      HEALTH_RESPONSE=$(curl -s -w "\n%{http_code}" http://localhost:8080/api/health 2>/dev/null)
      HTTP_CODE=$(echo "$HEALTH_RESPONSE" | tail -1)
      if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "503" ]; then
        # Health endpoint is responding (503 is ok, means service is up but checks failed)
        echo "✓ Next.js app started and ready (PID: $APP_PID, HTTP: $HTTP_CODE)"
        NEXTJS_READY=true
        break
      fi
    fi
  fi
  
  # Show progress every 10 seconds
  if [ $((i % 10)) -eq 0 ] && [ $i -lt 60 ]; then
    echo "   Still waiting... (${i}s elapsed)"
  fi
  
  if [ $i -eq 60 ]; then
    echo "⚠️  Next.js app may not have started properly after 60 seconds"
    echo "   Checking logs in /tmp/nextjs-app.log"
    echo "   Last few lines:"
    tail -10 /tmp/nextjs-app.log 2>/dev/null || echo "   No log file found"
  fi
done

echo ""
if [ "$IMAGE_SERVICE_READY" = true ] && [ "$NEXTJS_READY" = true ]; then
  echo "✅ Both services are running and ready!"
  echo ""
  echo "📍 Service URLs:"
  echo "   - Next.js: http://localhost:8080"
  echo "   - Image Service: http://localhost:8081"
  echo ""
  echo "🏥 Health Check Endpoints:"
  echo "   - Next.js: curl http://localhost:8080/api/health"
  echo "   - Image Service: curl http://localhost:8081/health"
else
  echo "⚠️  Services started but may not be fully ready"
  echo ""
  if [ "$IMAGE_SERVICE_READY" != true ]; then
    echo "❌ Image service did not become ready"
    echo "   Check logs: tail -f /tmp/image-service.log"
  fi
  if [ "$NEXTJS_READY" != true ]; then
    echo "❌ Next.js app did not become ready"
    echo "   Check logs: tail -f /tmp/nextjs-app.log"
  fi
  echo ""
  echo "📍 Service URLs (may not be ready):"
  echo "   - Next.js: http://localhost:8080"
  echo "   - Image Service: http://localhost:8081"
  echo ""
  echo "💡 Tip: Services may still be starting. Check the logs above for details."
fi
echo ""
echo "Press Ctrl+C to stop both services"
echo ""

# Wait for both processes
wait $IMAGE_SERVICE_PID $APP_PID

