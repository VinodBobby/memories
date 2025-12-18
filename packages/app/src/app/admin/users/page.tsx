import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';
import UserManagement from '@/components/admin/UserManagement';
import AppLayout from '@/components/layout/AppLayout';

export default async function AdminUsersPage() {
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (!user) {
    redirect('/auth/login');
  }

  const userIsAdmin = await isAdmin(user.id);
  if (!userIsAdmin) {
    redirect('/galleries');
  }

  return (
    <AppLayout>
      <div className="py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground">User Management</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Manage user accounts and roles
            </p>
          </div>
          <UserManagement />
        </div>
      </div>
    </AppLayout>
  );
}

