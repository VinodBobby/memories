# User Registration and Role Management

This document describes the user registration and role management system.

## Overview

The application supports:
- **User Registration**: Users can create accounts via the registration form
- **Role-Based Access Control**: Two roles are supported:
  - `user` (default): Regular users who can manage their own galleries
  - `admin`: Administrators who can manage all users and their roles

## Database Schema

### `users` Table

The `users` table extends `auth.users` with application-specific data, including role assignments:

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role VARCHAR(50) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

Note: The `id` column is both the primary key and a foreign key to `auth.users(id)`, ensuring a 1:1 relationship.

## User Registration

### Registration Flow

1. User visits `/auth/register`
2. User fills out registration form (email, password, confirm password)
3. Account is created via Supabase Auth
4. User is redirected to login page with success message
5. **Important**: The default `user` role should be assigned automatically

### Automatic Role Assignment

There are two ways to assign the default `user` role:

#### Option 1: Database Trigger (Recommended)

Set up a database trigger that automatically creates a `user_roles` record when a new user is created in `auth.users`. This requires database-level access.

#### Option 2: Webhook Handler

Configure your auth provider (Supabase) to call the webhook endpoint when a new user is created:

- **Endpoint**: `/api/auth/webhook`
- **Method**: POST
- **Payload**: Should include `record.id` or `user.id` with the new user's ID

To set up in Supabase:
1. Go to Database > Webhooks
2. Create a new webhook
3. Table: `auth.users`
4. Events: `INSERT`
5. HTTP Request: POST to `https://your-domain.com/api/auth/webhook`
6. Add header: `x-webhook-secret: YOUR_SECRET` (set `WEBHOOK_SECRET` in `.env.local`)

## Creating the First Admin

After running the migration, you need to manually create the first admin user:

```sql
-- Replace 'USER_ID_HERE' with the actual user ID from auth.users
-- Make sure you're using the correct schema
SET search_path TO api, public;

INSERT INTO users (id, role)
VALUES ('USER_ID_HERE', 'admin')
ON CONFLICT (id) DO UPDATE SET role = 'admin';
```

To find your user ID:
1. Sign up and log in
2. Check the Supabase dashboard > Authentication > Users
3. Copy the user ID (UUID)

**For detailed instructions, see [Assign Admin Role Guide](./assign-admin-role.md)**

## Admin Features

### User Management Page

Admins can access `/admin/users` to:
- View all users and their roles
- Update user roles (change between `user` and `admin`)

### Navigation

Admins will see an "Admin" link in the navigation bar that takes them to the user management page.

## API Endpoints

### GET `/api/users/roles`
Get the current user's role.

**Response:**
```json
{
  "role": "user" | "admin"
}
```

### PUT `/api/users/roles`
Update a user's role (admin only).

**Request Body:**
```json
{
  "userId": "uuid",
  "role": "user" | "admin"
}
```

### GET `/api/users`
Get all users with their roles (admin only).

**Response:**
```json
{
  "users": [
    {
      "id": "uuid",
      "role": "user",
      "created_at": "timestamp"
    }
  ]
}
```

## Role Checking Utilities

The `packages/app/src/lib/auth/roles.ts` file provides utilities:

- `getUserRole(userId)`: Get a user's role
- `isAdmin(userId)`: Check if a user is an admin
- `updateUserRole(userId, newRole, adminUserId)`: Update a user's role (admin only)

## Security

- Row Level Security (RLS) is enabled on the `user_roles` table
- Users can only view their own role
- Only admins can view all roles and update roles
- All API endpoints verify admin status before allowing role updates

## Migration

To set up the user roles system:

1. Run the migration:
   ```sql
   -- Apply database/migrations/002_add_user_roles.sql
   ```

2. Create the first admin (see above)

3. (Optional) Set up webhook for automatic role assignment

## Troubleshooting

### Users don't have roles assigned

If a user doesn't have a record in the `users` table:
1. The system defaults to `user` role
2. You can manually insert a record:
   ```sql
   INSERT INTO users (id, role) VALUES ('USER_ID', 'user');
   ```

### Admin can't access user management

1. Verify the user has `role = 'admin'` in the `users` table
2. Check that the migration was applied correctly
3. Verify RLS policies are set up correctly

