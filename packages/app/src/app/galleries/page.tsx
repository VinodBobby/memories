import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import GalleriesList from '@/components/galleries/GalleriesList';
import AppLayout from '@/components/layout/AppLayout';

export default async function GalleriesPage() {
  const auth = await createAuthServer();
  const {
    data: { user },
    error: userError,
  } = await auth.auth.getUser();

  // Debug logging in development
  if (process.env.NODE_ENV === 'development') {
    if (user) {
      console.log('[GalleriesPage] User found:', user.id);
    } else {
      console.log('[GalleriesPage] No user found. Error:', userError?.message);
    }
  }

  if (!user) {
    redirect('/auth/login');
  }

  const { data: galleries, error } = await auth
    .from('galleries')
    .select('*')
    .eq('user_id', user.id)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching galleries:', error);
  }

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900">My Galleries</h1>
          <a
            href="/galleries/new"
            className="bg-indigo-600 text-white px-4 py-2 rounded-md hover:bg-indigo-700"
          >
            Create Gallery
          </a>
        </div>
        <GalleriesList galleries={galleries || []} />
      </div>
    </AppLayout>
  );
}

