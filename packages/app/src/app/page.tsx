import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';

export default async function Home() {
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (!user) {
    redirect('/auth/login');
  }

  redirect('/galleries');
}

