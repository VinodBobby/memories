import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import RegisterForm from '@/components/auth/RegisterForm';

export default async function RegisterPage() {
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (user) {
    redirect('/galleries');
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="max-w-md w-full space-y-8 p-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Create your account
          </h2>
          <p className="mt-2 text-center text-sm text-gray-600">
            Join Memories to start organizing your photo galleries
          </p>
        </div>
        <RegisterForm />
      </div>
    </div>
  );
}




