import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import CreateGalleryForm from '@/components/galleries/CreateGalleryForm';
import AppLayout from '@/components/layout/AppLayout';

export default async function NewGalleryPage() {
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (!user) {
    redirect('/auth/login');
  }

  return (
    <AppLayout>
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-bold text-foreground mb-8">
          Create New Gallery
        </h1>
        <CreateGalleryForm />
      </div>
    </AppLayout>
  );
}

