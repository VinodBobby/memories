import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import LoginForm from '@/components/auth/LoginForm';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ registered?: string; confirm_email?: string }>;
}) {
  const auth = await createAuthServer();
  const {
    data: { user },
  } = await auth.auth.getUser();

  if (user) {
    redirect('/galleries');
  }

  const params = await searchParams;
  const registered = params?.registered === 'true';
  const confirmEmail = params?.confirm_email === 'true';

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="max-w-md w-full space-y-8 p-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            Sign in to Memories
          </h2>
        </div>
        {registered && !confirmEmail && (
          <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded">
            Account created successfully! Please sign in.
          </div>
        )}
        {confirmEmail && (
          <div className="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded">
            <p className="font-semibold">Email confirmation required</p>
            <p className="text-sm mt-1">
              Please check your email and click the confirmation link to activate your account.
              Once confirmed, you can sign in below.
            </p>
          </div>
        )}
        <LoginForm />
      </div>
    </div>
  );
}

