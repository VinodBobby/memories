# RLS Admin Policies Migration

## Problem

When an admin tries to delete a gallery or photo they don't own, they get an error:
```
new row violates row-level security policy for table "galleries"
```

This happens because the existing RLS policies only allow users to update their own galleries/photos, but don't include admin permissions.

## Solution

Run migration `004_add_admin_rls_policies.sql` to add admin policies for galleries and photos.

## Migration Details

The migration adds the following policies:

### Galleries
- **Admins can update any gallery**: Allows admins to soft-delete any gallery
- **Admins can view any gallery**: Allows admins to view any gallery for management

### Photos
- **Admins can update any photo**: Allows admins to soft-delete any photo
- **Admins can view any photo**: Allows admins to view any photo for management

## How to Apply

### Option 1: Supabase Dashboard
1. Go to your Supabase project dashboard
2. Navigate to **SQL Editor**
3. Copy the contents of `database/migrations/004_add_admin_rls_policies.sql`
4. Paste and run the SQL

### Option 2: psql Command Line
```bash
psql -h your-db-host -U postgres -d your-database -f database/migrations/004_add_admin_rls_policies.sql
```

### Option 3: Supabase CLI
```bash
supabase db push
```

## Verification

After running the migration, verify the policies exist:

```sql
-- Check galleries policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'galleries'
ORDER BY policyname;

-- Check photos policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'photos'
ORDER BY policyname;
```

You should see:
- `Admins can update any gallery`
- `Admins can view any gallery`
- `Admins can update any photo`
- `Admins can view any photo`

## Testing

1. Log in as an admin user
2. Try to delete a gallery you don't own
3. It should work without RLS errors

## Notes

- The policies use `EXISTS` subqueries to check if the current user is an admin
- This is efficient because it uses the indexed `users.role` column
- The policies work alongside existing user policies (both can be true)
- RLS uses OR logic - if any policy allows the operation, it succeeds


