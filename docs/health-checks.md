# Health Check Endpoints

Both services expose health check endpoints that can be used for monitoring, load balancing, and service discovery.

## Image Service Health Checks

**Endpoints:**
- `GET /live` - cheap liveness check for Docker container recovery
- `GET /ready` - readiness check for monitoring and load balancers
- `GET /health` - backward-compatible alias for `/ready`
- `GET /metrics` - Prometheus-compatible runtime metrics

**Port:** 8081

**Example:**
```bash
curl http://localhost:8081/live
curl http://localhost:8081/ready
curl http://localhost:8081/health
curl http://localhost:8081/metrics
```

**Liveness Response (200 OK):**
```json
{
  "status": "ok",
  "service": "image-service",
  "timestamp": "2024-11-20T22:30:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0"
}
```

**Readiness Response (200 OK):**
```json
{
  "status": "ok",
  "service": "image-service",
  "timestamp": "2024-11-20T22:30:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0",
  "checks": {
    "database": "ok",
    "disk": "ok",
    "processedFile": "ok"
  }
}
```

**Response (503 Service Unavailable):**
```json
{
  "status": "ok",
  "service": "image-service",
  "timestamp": "2024-11-20T22:30:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0",
  "checks": {
    "database": "error",
    "disk": "ok",
    "processedFile": "ok"
  }
}
```

**Checks Performed:**
- **Live**: verifies the Node process can respond without touching database or disk
- **Database**: verifies connection by querying `galleries` and `photos`
- **Disk**: verifies upload, processed, and video directories are accessible
- **Processed file**: reads a sentinel processed asset directly from disk with a timeout
- **Metrics**: exposes uptime, memory, event loop delay, request counters, limiter stats, and processing queue stats

## Next.js App Health Check

**Endpoint:** `GET /api/health`

**Port:** 8080

**Example:**
```bash
curl http://localhost:8080/api/health
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "service": "nextjs-app",
  "timestamp": "2024-11-20T22:30:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0",
  "checks": {
    "database": "ok",
    "imageService": "ok"
  }
}
```

**Response (503 Service Unavailable):**
```json
{
  "status": "ok",
  "service": "nextjs-app",
  "timestamp": "2024-11-20T22:30:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0",
  "checks": {
    "database": "ok",
    "imageService": "error"
  }
}
```

**Checks Performed:**
- **Database**: Verifies connection to the database by querying the `galleries` table
- **Image Service**: Verifies connectivity to the image service by calling its `/health` endpoint (3 second timeout)

## Usage

### Development

The `dev:all` script automatically checks health endpoints during startup to ensure services are ready.

### Monitoring

You can use these endpoints with monitoring tools:

```bash
# Check both services
curl http://localhost:8080/api/health
curl http://localhost:8081/ready

# Check with jq for formatted output
curl -s http://localhost:8080/api/health | jq
curl -s http://localhost:8081/ready | jq
```

### Load Balancers

These endpoints can be used as health checks for load balancers:
- **Path**: `/ready` or `/health` (image service), `/api/health` (Next.js app)
- **Expected Status**: 200 OK
- **Unhealthy Status**: 503 Service Unavailable

### Docker Health Checks

Docker should use `/live` so a transient database, disk sentinel, or external dependency issue does not create a restart loop:

```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost:8081/live"]
  interval: 30s
  timeout: 10s
  retries: 3
  start_period: 30s
```

The Compose stack also includes `autoheal`, which watches Docker health status and restarts containers labeled `autoheal=true` after Docker marks them unhealthy.

### Caddy Active Health Checks

This repository does not manage a Caddy container or Caddyfile. If Caddy is installed directly on the host, add an active upstream health check to the host's Caddyfile:

```caddyfile
images.example.com {
    reverse_proxy localhost:8081 {
        health_uri /live
        health_interval 30s
        health_timeout 5s
    }
}
```

Use `/live` for Caddy's upstream health check so Caddy only removes the origin when the process is not responding. Keep `/ready` or `/health` for external monitoring that should include database and storage readiness.

Startup diagnostics include optional Caddy checks:

```bash
./scripts/verify-pi-deployment.sh
./scripts/manage-volumes.sh --diagnose
```

The diagnostic script prints Caddy service status, recent `journalctl -u caddy` logs, and `caddy validate` output when Caddy is installed.

## Status Codes

- **200 OK**: Liveness passed, or all readiness checks passed
- **503 Service Unavailable**: One or more readiness checks failed

## Response Fields

- **status**: Overall service status (`"ok"` or `"error"`)
- **service**: Service identifier
- **timestamp**: ISO 8601 timestamp of the health check
- **uptime**: Process uptime in seconds
- **version**: Service version (from package.json)
- **checks**: Object containing individual check results (`"ok"` or `"error"`)


