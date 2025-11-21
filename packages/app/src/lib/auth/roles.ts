import { createDatabaseClient } from '@/lib/database/client';
import type { UserRole } from '@memories/shared';

/**
 * Get user role from database
 */
export async function getUserRole(userId: string): Promise<UserRole> {
  const db = createDatabaseClient();
  const { data, error } = await db
    .from('users')
    .select('role')
    .eq('id', userId)
    .single();

  if (error || !data) {
    // Default to 'user' if no role found
    return 'user';
  }

  return data.role as UserRole;
}

/**
 * Check if user is admin
 */
export async function isAdmin(userId: string): Promise<boolean> {
  const role = await getUserRole(userId);
  return role === 'admin';
}

/**
 * Update user role (admin only)
 */
export async function updateUserRole(
  userId: string,
  newRole: UserRole,
  adminUserId: string
): Promise<{ success: boolean; error?: string }> {
  // Verify admin
  const isUserAdmin = await isAdmin(adminUserId);
  if (!isUserAdmin) {
    return { success: false, error: 'Unauthorized: Admin access required' };
  }

  const db = createDatabaseClient();
  const { error } = await db
    .from('users')
    .upsert({
      id: userId,
      role: newRole,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

/**
 * Get all users with their roles (admin only)
 * Note: This returns users records. To get user emails, you may need
 * to use the service role key or set up a database function.
 */
export async function getAllUsersWithRoles(adminUserId: string) {
  // Verify admin
  const isUserAdmin = await isAdmin(adminUserId);
  if (!isUserAdmin) {
    throw new Error('Unauthorized: Admin access required');
  }

  const db = createDatabaseClient();
  const { data, error } = await db
    .from('users')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch users: ${error.message}`);
  }

  return data || [];
}

