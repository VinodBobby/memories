# Port Conflict Resolution

## Issue: Port Already in Use

If you see `EADDRINUSE: address already in use :::8080`, a process is already using that port.

## Quick Solutions

### Option 1: Kill the Process Using Port 8080

**Find the process:**
```bash
lsof -ti:8080
```

**Kill it:**
```bash
lsof -ti:8080 | xargs kill -9
```

**Or in one command:**
```bash
kill -9 $(lsof -ti:8080)
```

### Option 2: Use a Different Port

**For Next.js app:**
```bash
PORT=9002 pnpm dev
```

**Or update package.json:**
```json
"dev": "next dev -p 9002"
```

### Option 3: Check All Node Processes

**List all Node processes:**
```bash
ps aux | grep node
```

**Kill specific Next.js processes:**
```bash
pkill -f "next dev"
```

## Common Causes

1. **Previous dev server still running** - Check other terminal windows
2. **Another Next.js project** - Running on the same port
3. **Zombie process** - Process didn't exit cleanly

## Prevention

Always stop dev servers with `Ctrl+C` before starting new ones.

## Verify Port is Free

```bash
# Check if port is in use
lsof -i:8080

# Or
netstat -an | grep 8080
```

If nothing is returned, the port is free.




