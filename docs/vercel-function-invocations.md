# Vercel Function Invocations Analysis

This document outlines all function invocations happening in the Vercel deployment context.

## Function Invocation Types

### 1. Edge Functions (Middleware)
**Location:** `packages/app/src/middleware.ts`

**Runs on:** Every page request (excluding API routes and static files)

**Invokes:**
- `createServerClient()` - Creates Supabase client
- `auth.getUser()` - Validates user session (Supabase API call)

**Frequency:** Once per page navigation
**Runtime:** Edge Runtime

**Optimization Status:** ✅ Already optimized (skips API routes and static files)

---

### 2. Server Components (Page Components)

Each page component runs as a server-side function on Vercel.

#### `/` (Home Page)
**File:** `packages/app/src/app/page.tsx`
- `createAuthServer()` → calls `getUser()` internally
- Redirects if no user

#### `/galleries` (Galleries List)
**File:** `packages/app/src/app/galleries/page.tsx`
- `createAuthServer()` → calls `getUser()` internally
- Database query: `SELECT * FROM galleries WHERE user_id = ? AND is_deleted = false`

#### `/galleries/[id]` (Gallery Detail)
**File:** `packages/app/src/app/galleries/[id]/page.tsx`
- `createAuthServer()` → calls `getUser()` internally
- Database query 1: `SELECT * FROM galleries WHERE id = ? AND user_id = ?`
- Database query 2: `SELECT * FROM photos WHERE gallery_id = ? AND is_deleted = false`

#### `/galleries/new` (New Gallery)
**File:** `packages/app/src/app/galleries/new/page.tsx`
- `createAuthServer()` → calls `getUser()` internally

#### `/admin/users` (Admin Users)
**File:** `packages/app/src/app/admin/users/page.tsx`
- `createAuthServer()` → calls `getUser()` internally
- `isAdmin(user.id)` → calls `getUserRole()` → calls `createAuthServer()` again → database query

#### `/auth/login` (Login Page)
**File:** `packages/app/src/app/auth/login/page.tsx`
- `createAuthServer()` → calls `getUser()` internally

#### `/auth/register` (Register Page)
**File:** `packages/app/src/app/auth/register/page.tsx`
- `createAuthServer()` → calls `getUser()` internally

**Frequency:** Once per page load/navigation
**Runtime:** Node.js Runtime (Server Components)

**Optimization Status:** ⚠️ **Potential Issue:** `createAuthServer()` calls `getUser()` internally, causing duplicate auth calls (middleware + server component)

---

### 3. API Routes (Serverless Functions)

#### `/api/users/roles` (GET)
**File:** `packages/app/src/app/api/users/roles/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- `getUserRole(user.id)` → calls `createAuthServer()` again → database query
- **Cache:** 5 minutes (private)

**Optimization Status:** ✅ Cached, but `getUserRole()` creates duplicate `createAuthServer()` call

#### `/api/users/roles` (PUT)
**File:** `packages/app/src/app/api/users/roles/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- `isAdmin(user.id)` → calls `getUserRole()` → calls `createAuthServer()` again → database query
- `updateUserRole()` → database update

#### `/api/users` (GET)
**File:** `packages/app/src/app/api/users/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- `isAdmin(user.id)` → calls `getUserRole()` → calls `createAuthServer()` again → database query
- Database query: `SELECT * FROM users ORDER BY created_at DESC`
- **Cache:** 30 seconds (private)

#### `/api/users/create` (POST)
**File:** `packages/app/src/app/api/users/create/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- Database insert: `INSERT INTO users`

#### `/api/visits` (POST)
**File:** `packages/app/src/app/api/visits/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- Database insert: `INSERT INTO visits`
- **Client-side:** Called once per 24 hours (localStorage cache)

**Optimization Status:** ✅ Visit logging optimized

#### `/api/health` (GET)
**File:** `packages/app/src/app/api/health/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- Database query: `SELECT id FROM galleries LIMIT 1`
- External fetch: `GET ${IMAGE_SERVICE_URL}/health`

**Optimization Status:** ⚠️ Only called by monitoring, not by app

#### `/api/auth/login` (POST)
**File:** `packages/app/src/app/api/auth/login/route.ts`
- `createServerClient()` - Creates Supabase client
- `auth.signInWithPassword()` - Supabase API call

#### `/api/auth/logout` (POST)
**File:** `packages/app/src/app/api/auth/logout/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- `auth.signOut()` - Supabase API call

#### `/api/auth/callback` (GET)
**File:** `packages/app/src/app/api/auth/callback/route.ts`
- `createAuthServer()` → calls `getUser()` internally
- `auth.exchangeCodeForSession()` - Supabase API call
- Database insert: `INSERT INTO users` (if new user)

#### `/api/auth/webhook` (POST)
**File:** `packages/app/src/app/api/auth/webhook/route.ts`
- Supabase webhook handler
- Database operations based on webhook payload

**Frequency:** On-demand (client-initiated)
**Runtime:** Node.js Runtime (Serverless Functions)

---

## Key Findings

### Duplicate Auth Calls

**Problem:** `createAuthServer()` calls `auth.getUser()` internally (line 64 in `server.ts`), which means:

1. **Middleware** calls `getUser()` on every page request
2. **Server Component** calls `createAuthServer()` which calls `getUser()` again
3. **Result:** 2x auth calls per page load

**Example Flow:**
```
User visits /galleries
├─ Middleware: getUser() ✅
└─ GalleriesPage: createAuthServer() → getUser() ❌ (duplicate)
```

### Nested createAuthServer() Calls

**Problem:** Functions like `getUserRole()` and `isAdmin()` call `createAuthServer()` again, creating nested calls:

```
/api/users/roles GET
├─ createAuthServer() → getUser() ✅
└─ getUserRole() 
   └─ createAuthServer() → getUser() ❌ (duplicate)
```

### Database Query Duplication

Some pages make multiple database queries that could potentially be optimized:
- `/galleries/[id]` makes 2 separate queries (gallery + photos)
- Could potentially be combined or cached

---

## Optimization Opportunities

### 1. Remove getUser() from createAuthServer()
**Impact:** High - Eliminates duplicate auth calls
**Risk:** Low - Middleware already validates auth
**Action:** Remove lines 63-67 from `packages/app/src/lib/auth/server.ts`

### 2. Pass auth client to helper functions
**Impact:** Medium - Eliminates nested `createAuthServer()` calls
**Risk:** Low - Requires refactoring helper functions
**Action:** Modify `getUserRole()`, `isAdmin()` to accept auth client as parameter

### 3. Add React Cache for Server Components
**Impact:** Medium - Caches auth calls within same request
**Risk:** Low - Next.js built-in feature
**Action:** Use `cache()` from React to dedupe `createAuthServer()` calls

### 4. Combine Database Queries
**Impact:** Low - Reduces database round trips
**Risk:** Low - Minor performance improvement
**Action:** Use Supabase joins or combine queries where possible

### 5. Add ISR (Incremental Static Regeneration)
**Impact:** High - Reduces server-side function invocations
**Risk:** Medium - Requires careful cache invalidation
**Action:** Add `revalidate` to static pages where appropriate

---

## Current Invocation Count (Per Page Visit)

### Typical User Flow: Visit Gallery Page

1. **Middleware** (Edge): 1 invocation
   - `getUser()` call

2. **Server Component** (`/galleries/[id]/page.tsx`): 1 invocation
   - `createAuthServer()` → `getUser()` (duplicate)
   - Database query: gallery
   - Database query: photos

3. **Client-side** (Browser): 1 invocation
   - `/api/visits` POST (once per 24 hours, cached)

4. **Client-side** (Browser): 1 invocation
   - `/api/users/roles` GET (once per 24 hours, cached)

**Total:** ~4 function invocations per page visit (after optimizations)
**Before optimizations:** ~6-8 invocations per page visit

---

## Summary

**Current State:**
- ✅ Middleware optimized (skips API routes)
- ✅ Client-side API calls cached (24-hour localStorage)
- ✅ Visit logging optimized (24-hour localStorage)
- ⚠️ Duplicate auth calls (middleware + server components)
- ⚠️ Nested `createAuthServer()` calls in helper functions

**Recommended Next Steps:**
1. Remove `getUser()` call from `createAuthServer()` (highest impact)
2. Refactor helper functions to accept auth client (medium impact)
3. Add React cache for server components (medium impact)



