import { redirect } from 'next/navigation';
import { createAuthServer } from '@/lib/auth/server';
import LoginForm from '@/components/auth/LoginForm';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ImageIcon, Share2, Heart } from 'lucide-react';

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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-emerald-50 flex flex-col">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-10 left-10 w-32 h-32 bg-blue-400/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute bottom-20 right-10 w-40 h-40 bg-teal-400/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute top-1/2 left-1/3 w-28 h-28 bg-emerald-300/10 rounded-full blur-3xl animate-pulse" />
      </div>

      {/* Main content */}
      <div className="flex-1 flex items-center justify-center px-4 py-8 relative z-10">
        <div className="w-full max-w-2xl">
          <div className="grid md:grid-cols-2 gap-8 items-center">
            {/* Left side - Visual content */}
            <div className="hidden md:flex flex-col gap-6 items-center justify-center">
              <div className="space-y-4 text-center">
                <h1 className="text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-teal-500">
                  Memories
                </h1>
                <p className="text-lg text-foreground/70 font-medium">Capture, share, and celebrate your moments</p>
              </div>

              {/* Feature icons */}
              <div className="grid grid-cols-3 gap-4 w-full">
                <div className="flex flex-col items-center gap-2 p-4 bg-white rounded-lg shadow-sm hover:shadow-md transition-shadow">
                  <ImageIcon className="w-8 h-8 text-blue-600" />
                  <span className="text-sm font-medium text-foreground/80">Upload</span>
                </div>
                <div className="flex flex-col items-center gap-2 p-4 bg-white rounded-lg shadow-sm hover:shadow-md transition-shadow">
                  <Share2 className="w-8 h-8 text-emerald-600" />
                  <span className="text-sm font-medium text-foreground/80">Share</span>
                </div>
                <div className="flex flex-col items-center gap-2 p-4 bg-white rounded-lg shadow-sm hover:shadow-md transition-shadow">
                  <Heart className="w-8 h-8 text-teal-500" />
                  <span className="text-sm font-medium text-foreground/80">Cherish</span>
                </div>
              </div>

              {/* Decorative quote */}
              <div className="mt-8 p-6 bg-gradient-to-br from-blue-500/5 to-teal-500/5 rounded-xl border border-blue-200/50">
                <p className="text-center text-foreground/70 italic">
                  {"Every photo tells a story. Let's celebrate yours together!"}
                </p>
              </div>
            </div>

            {/* Right side - Login form */}
            <div className="w-full">
              <Card className="border-0 shadow-2xl bg-white/95 backdrop-blur-sm">
                <CardHeader className="space-y-2">
                  <CardTitle className="text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-teal-500">
                    Welcome Back!
                  </CardTitle>
                  <CardDescription className="text-base">Sign in to continue sharing your memories</CardDescription>
                </CardHeader>

                <CardContent>
                  {registered && !confirmEmail && (
                    <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg mb-5">
                      Account created successfully! Please sign in.
                    </div>
                  )}
                  {confirmEmail && (
                    <div className="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded-lg mb-5">
                      <p className="font-semibold">Email confirmation required</p>
                      <p className="text-sm mt-1">
                        Please check your email and click the confirmation link to activate your account.
                        Once confirmed, you can sign in below.
                      </p>
                    </div>
                  )}
                  <LoginForm />
                </CardContent>
              </Card>

              {/* Mobile-only messaging */}
              <div className="md:hidden mt-6 text-center space-y-3">
                <p className="text-sm text-foreground/70">Share your precious moments with friends and family</p>
                <div className="flex justify-center gap-3">
                  <ImageIcon className="w-6 h-6 text-blue-600" />
                  <Share2 className="w-6 h-6 text-emerald-600" />
                  <Heart className="w-6 h-6 text-teal-500" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center py-6 text-sm text-foreground/50 relative z-10">
        <p>© {new Date().getFullYear()} Moksay. All moments matter.</p>
      </div>
    </div>
  );
}
