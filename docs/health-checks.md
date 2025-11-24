# Health Check Endpoints

Both services expose health check endpoints that can be used for monitoring, load balancing, and service discovery.

## Image Service Health Check

**Endpoint:** `GET /health`

**Port:** 8081

**Example:**
```bash
curl http://localhost:8081/health
```

**Response (200 OK):**
```json
{
  "status": "ok",
  "service": "image-service",
  "timestamp": "2024-11-20T22:30:00.000Z",
  "uptime": 123.45,
  "version": "1.0.0",
  "checks": {
    "database": "ok",
    "disk": "ok"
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
    "disk": "ok"
  }
}
```

**Checks Performed:**
- **Database**: Verifies connection to the database by querying the `galleries` table
- **Disk**: Verifies that upload and processed directories are accessible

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
curl http://localhost:8081/health

# Check with jq for formatted output
curl -s http://localhost:8080/api/health | jq
curl -s http://localhost:8081/health | jq
```

### Load Balancers

These endpoints can be used as health checks for load balancers:
- **Path**: `/health` (image service) or `/api/health` (Next.js app)
- **Expected Status**: 200 OK
- **Unhealthy Status**: 503 Service Unavailable

### Docker Health Checks

For Docker containers, you can use these endpoints in your healthcheck configuration:

```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost:8081/health"]
  interval: 30s
  timeout: 10s
  retries: 3
```

## Status Codes

- **200 OK**: All checks passed, service is healthy
- **503 Service Unavailable**: One or more checks failed, service is unhealthy

## Response Fields

- **status**: Overall service status (`"ok"` or `"error"`)
- **service**: Service identifier
- **timestamp**: ISO 8601 timestamp of the health check
- **uptime**: Process uptime in seconds
- **version**: Service version (from package.json)
- **checks**: Object containing individual check results (`"ok"` or `"error"`)




