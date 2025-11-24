# Realtime Performance Fix

## Issue

Database performance monitoring shows locks on `realtime.schema_migrations` table:

```sql
LOCK TABLE "realtime"."schema_migrations" IN SHARE UPDATE EXCLUSIVE MODE
```

This occurs because Supabase clients initialize Realtime by default, even when not using it.

## Solution

### Option 1: Disable Realtime at Supabase Project Level (Recommended)

1. Go to your Supabase Dashboard
2. Navigate to **Project Settings** > **API**
3. Find the **Realtime** section
4. Disable Realtime for your project

This prevents all Realtime initialization and eliminates the lock issue.

### Option 2: Monitor and Optimize

If you need Realtime for other parts of your application:

1. Ensure you're not creating unnecessary Supabase client instances
2. Use connection pooling where possible
3. Monitor the `realtime.schema_migrations` table for lock contention
4. Consider using Supabase's connection pooler

## Current Configuration

All Supabase clients in this codebase are configured without Realtime options, as the client libraries don't support disabling it via configuration. The clients will only initialize Realtime if you explicitly subscribe to channels.

## Files Modified

- `packages/app/src/lib/auth/server.ts`
- `packages/app/src/lib/auth/client.ts`
- `packages/app/src/middleware.ts`
- `packages/app/src/app/api/auth/login/route.ts`
- `packages/app/src/app/api/auth/callback/route.ts`
- `packages/app/src/app/api/auth/webhook/route.ts`
- `packages/app/src/app/api/users/create/route.ts`
- `packages/image-service/src/db-client.ts`

All clients are configured to use only the `api` schema and don't include Realtime configuration.

## Verification

After disabling Realtime at the project level, monitor your database for:
- Reduced lock contention on `realtime.schema_migrations`
- Improved query performance
- No Realtime-related errors in logs



