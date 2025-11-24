# Multiple Services Trying to Use Port 8080

## Problem

When running `pnpm dev:all` or multiple terminal sessions, you might see:
```
Error: listen EADDRINUSE: address already in use :::8080
```

This happens when multiple Next.js instances try to bind to port 8080 simultaneously.

## Root Causes

1. **Multiple Terminal Sessions**: Running `pnpm dev` in multiple terminals
2. **Zombie Process**: Previous dev server didn't exit cleanly
3. **Parallel Execution**: `pnpm dev:all` starts both services, but if app fails, it might retry
4. **Port Already Bound**: Another process (not Next.js) is using port 8080

## Solutions

### Quick Fix: Free the Port

```bash
# Kill all processes on ports 8080 and 8081
pnpm kill:ports

# Or manually
kill -9 $(lsof -ti:8080) 2>/dev/null
kill -9 $(lsof -ti:8081) 2>/dev/null
```

### Recommended: Use Separate Terminals

**Terminal 1: Image Service**
```bash
pnpm image-service:dev
```

**Terminal 2: Next.js App**
```bash
pnpm dev
```

This gives you better control and visibility into each service.

### Alternative: Use dev:all (with caution)

If you want to use `pnpm dev:all`, make sure:
1. Ports 8080 and 8081 are free first: `pnpm kill:ports`
2. No other terminal is running dev servers
3. If you see errors, stop with `Ctrl+C` and restart

### Check What's Using Port 8080

```bash
# Find the process
lsof -i:8080

# Or with netstat
netstat -an | grep 8080 | grep LISTEN

# Kill all Next.js processes
pkill -f "next dev"
```

## Prevention

1. **Always stop dev servers properly**: Press `Ctrl+C` in the terminal
2. **Check ports before starting**: `lsof -i:8080` and `lsof -i:8081`
3. **Use separate terminals**: More reliable than parallel execution
4. **Kill ports before starting**: `pnpm kill:ports` then start services

## Debugging

If port 8080 shows as LISTEN but `lsof` can't find it:

```bash
# Find process by PID from netstat
netstat -anv | grep 8080 | grep LISTEN
# Note the PID, then:
kill -9 <PID>

# Or kill all node processes (nuclear option)
killall -9 node
```

## Best Practice

Use two separate terminals for development:
- **Terminal 1**: Image service (`pnpm image-service:dev`)
- **Terminal 2**: Next.js app (`pnpm dev`)

This prevents conflicts and makes debugging easier.




