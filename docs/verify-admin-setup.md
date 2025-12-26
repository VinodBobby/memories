# Verify Admin Setup

## Step 1: Verify You're an Admin

Run this SQL in your Supabase SQL Editor:

```sql
SET search_path TO api, public;

-- Check your user role
SELECT id, role FROM users WHERE id = auth.uid();
```

You should see `role = 'admin'`. If not, assign yourself admin:

```sql
SET search_path TO api, public;

UPDATE users SET role = 'admin' WHERE id = auth.uid();
```

## Step 2: Verify RLS Policies Exist

Check if admin policies are applied:

```sql
SET search_path TO api, public;

-- Check galleries policies
SELECT policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'api' AND tablename = 'galleries'
ORDER BY policyname;
```

You should see:
- `Users can view their own galleries`
- `Admins can view any gallery` ← **This must exist**
- `Users can update their own galleries`
- `Admins can update any gallery` ← **This must exist**

## Step 3: Test Admin Query

Test if you can see all galleries as admin:

```sql
SET search_path TO api, public;

-- This should return ALL galleries (not just yours)
SELECT id, name, user_id, created_at 
FROM galleries 
WHERE is_deleted = false
ORDER BY created_at DESC;
```

If this returns only your galleries, the RLS policy isn't working.

## Step 4: Apply Migration if Missing

If the admin policies don't exist, run the migration:

```sql
-- Copy and paste the entire contents of:
-- database/migrations/004_add_admin_rls_policies.sql
```

Or run it via Supabase CLI:
```bash
supabase db push
```

**If admins still can't see all galleries after running the migration**, run the fix script:

```sql
-- Copy and paste the entire contents of:
-- database/migrations/004_fix_admin_policies.sql
```

This fixes schema resolution issues in the `is_admin` function and policies.

## Step 5: Check Browser Console

1. Open browser DevTools (F12)
2. Go to Console tab
3. Refresh the galleries page
4. Look for logs like:
   - `[Galleries API] User: ... Role: admin IsAdmin: true`
   - `[Galleries API] Admin user - fetching all galleries (no user_id filter)`
   - `[Galleries API] Fetched galleries: X galleries`

If you see `IsAdmin: false`, your role isn't set correctly in the database.

## Step 6: Clear Cache

After making changes:
1. Clear browser localStorage:
   ```javascript
   // In browser console
   localStorage.clear();
   ```
2. Log out and log back in
3. Refresh the page

## Troubleshooting

### Still only seeing your galleries?

1. **Check RLS policies are applied:**
   ```sql
   SELECT * FROM pg_policies WHERE tablename = 'galleries' AND policyname LIKE '%Admin%';
   ```

2. **Check your role in database:**
   ```sql
   SELECT * FROM users WHERE id = auth.uid();
   ```

3. **Test RLS directly:**
   ```sql
   -- As admin, this should work
   SELECT * FROM galleries WHERE is_deleted = false LIMIT 5;
   ```

4. **Check API response:**
   - Open Network tab in DevTools
   - Refresh galleries page
   - Check `/api/galleries` response
   - Should see all galleries if you're admin

### Getting RLS errors?

The migration might not have been applied. Run it again:
```sql
-- Run database/migrations/004_add_admin_rls_policies.sql
```

### Role shows as 'user'?

Update it:
```sql
UPDATE users SET role = 'admin' WHERE id = 'YOUR_USER_ID';
```


