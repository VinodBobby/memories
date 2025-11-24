# How to Assign Admin Role to a User

This guide explains the different methods to assign an admin role to a user.

## Methods

### Method 1: Using Admin UI (Recommended - If You're Already an Admin)

If you already have admin access:

1. **Log in** to the application
2. **Navigate** to `/admin/users` (click "Admin" in the navigation bar)
3. **Find the user** in the user management table
4. **Select "Admin"** from the role dropdown
5. **Role is updated** automatically

**Requirements:**
- You must already be an admin
- User must exist in the system

### Method 2: Direct SQL (For First Admin or Database Access)

If you need to create the **first admin** or have direct database access:

#### Step 1: Find the User ID

**Option A: From Supabase Dashboard**
1. Go to your Supabase project dashboard
2. Navigate to **Authentication** → **Users**
3. Find the user by email
4. Copy the **User ID** (UUID)

**Option B: From Application**
1. Log in as the user
2. Check browser DevTools → Application → Local Storage
3. Look for user ID in stored data
4. Or check the database directly

#### Step 2: Run SQL Query

Execute this SQL in your database (Supabase SQL Editor or psql):

```sql
-- Replace 'USER_ID_HERE' with the actual user ID
INSERT INTO api.users (id, role)
VALUES ('USER_ID_HERE', 'admin')
ON CONFLICT (id) DO UPDATE SET role = 'admin';
```

**Example:**
```sql
INSERT INTO api.users (id, role)
VALUES ('123e4567-e89b-12d3-a456-426614174000', 'admin')
ON CONFLICT (id) DO UPDATE SET role = 'admin';
```

**Note:** The `ON CONFLICT` clause ensures:
- If user record exists → Updates role to 'admin'
- If user record doesn't exist → Creates new record with 'admin' role

### Method 3: Using API Endpoint (Programmatic)

If you have admin access and want to automate or use API:

**Endpoint:** `PUT /api/users/roles`

**Request:**
```bash
curl -X PUT https://your-domain.com/api/users/roles \
  -H "Content-Type: application/json" \
  -H "Cookie: your-auth-cookie" \
  -d '{
    "userId": "USER_ID_HERE",
    "role": "admin"
  }'
```

**From JavaScript/TypeScript:**
```typescript
const response = await fetch('/api/users/roles', {
  method: 'PUT',
  headers: {
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    userId: 'USER_ID_HERE',
    role: 'admin',
  }),
});

const data = await response.json();
```

**Requirements:**
- You must be authenticated as an admin
- Valid session cookie/token

### Method 4: Using Database Client (psql, pgAdmin, etc.)

If you have direct database access:

```sql
-- Connect to your database
-- Make sure you're using the correct schema
SET search_path TO api, public;

-- Check if user exists in auth.users
SELECT id, email FROM auth.users WHERE email = 'user@example.com';

-- Assign admin role
INSERT INTO users (id, role)
VALUES (
  (SELECT id FROM auth.users WHERE email = 'user@example.com'),
  'admin'
)
ON CONFLICT (id) DO UPDATE SET role = 'admin';
```

## Creating the First Admin

Since you need an admin to create other admins, the first admin must be created via SQL:

### Step-by-Step: Create First Admin

1. **Sign up** a user account (or use existing account)
2. **Get the user ID:**
   - Supabase Dashboard → Authentication → Users
   - Or run: `SELECT id, email FROM auth.users;`
3. **Run SQL:**
   ```sql
   INSERT INTO api.users (id, role)
   VALUES ('YOUR_USER_ID', 'admin')
   ON CONFLICT (id) DO UPDATE SET role = 'admin';
   ```
4. **Verify:**
   - Log out and log back in
   - You should see "Admin" link in navigation
   - Visit `/admin/users` to confirm access

## Verification

After assigning admin role, verify it worked:

### Check in Database
```sql
SELECT id, role FROM api.users WHERE id = 'USER_ID';
-- Should return: role = 'admin'
```

### Check in Application
1. **Log out and log back in** (role is cached)
2. **Check navigation** - should see "Admin" link
3. **Visit** `/admin/users` - should see user management page
4. **Check user list** - your role should show as "admin"

### Check via API
```bash
curl https://your-domain.com/api/users/roles \
  -H "Cookie: your-auth-cookie"
# Should return: {"role": "admin"}
```

## Troubleshooting

### Admin Role Not Working

**Problem:** Assigned admin but can't access admin features

**Solutions:**
1. **Clear cache and log out/in:**
   - Clear browser localStorage
   - Log out completely
   - Log back in
   - Role is cached for 24 hours

2. **Verify in database:**
   ```sql
   SELECT * FROM api.users WHERE id = 'USER_ID';
   ```
   - Should show `role = 'admin'`

3. **Check RLS policies:**
   - Ensure RLS policies allow admin access
   - Verify migration `002_add_user_roles.sql` was applied

4. **Check API response:**
   ```bash
   # Should return admin role
   curl /api/users/roles
   ```

### User Not Found in Database

**Problem:** User exists in `auth.users` but not in `api.users`

**Solution:**
```sql
-- Create user record with admin role
INSERT INTO api.users (id, role)
VALUES ('USER_ID', 'admin');
```

### Can't Access Admin Page

**Problem:** Getting redirected from `/admin/users`

**Solutions:**
1. Verify you're logged in
2. Check role in database: `SELECT role FROM api.users WHERE id = 'YOUR_ID';`
3. Clear browser cache and cookies
4. Check browser console for errors

### Role Update Not Reflecting

**Problem:** Updated role in database but UI still shows old role

**Solutions:**
1. **Clear localStorage:**
   ```javascript
   // In browser console
   localStorage.removeItem('user_role');
   localStorage.removeItem('user_role_fetched');
   ```
2. **Log out and log back in**
3. **Hard refresh** the page (Ctrl+Shift+R or Cmd+Shift+R)

## Security Notes

- **Only admins** can assign admin roles via UI/API
- **First admin** must be created via SQL (chicken-and-egg problem)
- **RLS policies** prevent non-admins from viewing/updating roles
- **Role changes** take effect after logout/login (cache refresh)

## Quick Reference

### SQL Template
```sql
-- Assign admin role
INSERT INTO api.users (id, role)
VALUES ('USER_ID', 'admin')
ON CONFLICT (id) DO UPDATE SET role = 'admin';

-- Remove admin role (set back to user)
UPDATE api.users SET role = 'user' WHERE id = 'USER_ID';

-- Check user role
SELECT id, role FROM api.users WHERE id = 'USER_ID';
```

### API Template
```typescript
// Assign admin role
await fetch('/api/users/roles', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    userId: 'USER_ID',
    role: 'admin',
  }),
});
```

## Summary

- **First admin:** Must use SQL (Method 2)
- **Subsequent admins:** Use Admin UI (Method 1) or API (Method 3)
- **Always verify:** Check database and log out/in after changes
- **Cache:** Role is cached for 24 hours, clear cache if needed


