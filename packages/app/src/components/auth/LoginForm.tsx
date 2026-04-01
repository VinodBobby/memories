'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Lock, Mail } from 'lucide-react';
import Link from 'next/link';
import type { Provider } from '@supabase/supabase-js';

export default function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<Provider | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const router = useRouter();
  const auth = useAuth();

  const handleOAuthSignIn = async (provider: Provider) => {
    setOauthLoading(provider);
    setError(null);

    try {
      // Google-specific query parameters for refresh tokens
      const queryParams = provider === 'google' 
        ? {
            access_type: 'offline',
            prompt: 'consent',
          }
        : undefined;

      const { data, error: oauthError } = await auth.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/api/auth/callback`,
          ...(queryParams && { queryParams }),
        },
      });

      if (oauthError) {
        throw oauthError;
      }

      // Redirect to OAuth provider
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error('No redirect URL received from OAuth provider');
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error 
        ? err.message 
        : `Failed to sign in with ${provider}`;
      setError(errorMessage);
      setOauthLoading(null);
    }
  };

  const handleForgotPassword = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Please enter your email address first');
      return;
    }

    setError(null);
    setResetLoading(true);
    setResetSent(false);

    try {
      const { error: resetError } = await auth.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/api/auth/callback?type=recovery`,
      });

      if (resetError) {
        throw resetError;
      }

      setResetSent(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send password reset email');
    } finally {
      setResetLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      // Use browser client for login - it handles cookies automatically
      const { data, error } = await auth.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        // Handle email not confirmed error
        if (error.message.includes('Email not confirmed') || error.message.includes('email_not_confirmed')) {
          setError(
            'Please check your email and click the confirmation link before signing in. ' +
            'If you did not receive the email, check your spam folder or request a new confirmation email.'
          );
          setLoading(false);
          return;
        }
        throw error;
      }

      // Wait for session to be established and cookies to be set
      if (data.session) {
        // Clear any stale OAuth cookies that might interfere
        // The auth-token-code-verifier cookie can cause issues
        document.cookie.split(";").forEach((c) => {
          const cookieName = c.trim().split("=")[0];
          if (cookieName.startsWith("sb-") && cookieName.includes("code-verifier")) {
            document.cookie = `${cookieName}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
          }
        });

        // Refresh the router cache
        router.refresh();
        // Give time for cookies to be set by Supabase
        await new Promise((resolve) => setTimeout(resolve, 500));
        // Force a full page reload to ensure cookies are sent
        window.location.href = '/galleries';
      } else {
        // Fallback: use router with refresh
        router.push('/galleries');
        router.refresh();
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Email field */}
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-semibold text-foreground">
          Email Address
        </label>
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-blue-600/60" />
          <Input
            id="email"
            type="email"
            placeholder="your@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="pl-10 h-10"
            required
            autoComplete="email"
          />
        </div>
      </div>

      {/* Password field */}
      <div className="space-y-2">
        <label htmlFor="password" className="text-sm font-semibold text-foreground">
          Password
        </label>
        <div className="relative">
          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-blue-600/60" />
          <Input
            id="password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="pl-10 h-10"
            required
            autoComplete="current-password"
          />
        </div>
      </div>

      {/* Forgot password link */}
      <div className="flex justify-end">
        {resetSent ? (
          <div className="text-sm pb-2 text-green-600 font-medium">
            Password reset email sent! Check your inbox.
          </div>
        ) : (
          <button
            type="button"
            onClick={handleForgotPassword}
            disabled={resetLoading || !email}
            className="text-sm pb-2 text-blue-600 hover:text-teal-600 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {resetLoading ? 'Sending...' : 'Forgot password?'}
          </button>
        )}
      </div>

      {/* Sign in button */}
      <Button
        type="submit"
        disabled={loading}
        className="w-full"
      >
        {loading ? 'Signing in...' : 'Sign In'}
      </Button>

      {/* Divider */}
      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border"></div>
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="p-2 bg-card text-muted-foreground">Or continue with</span>
        </div>
      </div>

      {/* OAuth providers */}
      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={() => handleOAuthSignIn('google')}
          disabled={!!oauthLoading}
          className="h-10 w-full border border-input bg-background hover:bg-accent hover:text-accent-foreground gap-2"
        >
          {oauthLoading === 'google' ? (
            <span className="text-sm">Loading...</span>
          ) : (
            <>
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span className="text-sm font-medium">Google</span>
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => handleOAuthSignIn('azure')}
          disabled={!!oauthLoading}
          className="h-10 w-full border border-input bg-background hover:bg-accent hover:text-accent-foreground gap-2"
        >
          {oauthLoading === 'azure' ? (
            <span className="text-sm">Loading...</span>
          ) : (
            <>
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 23 23" fill="none">
                <rect x="0" y="0" width="11" height="11" fill="#F25022" />
                <rect x="12" y="0" width="11" height="11" fill="#7FBA00" />
                <rect x="0" y="12" width="11" height="11" fill="#00A4EF" />
                <rect x="12" y="12" width="11" height="11" fill="#FFB900" />
              </svg>
              <span className="text-sm font-medium">Microsoft</span>
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => handleOAuthSignIn('facebook')}
          disabled={!!oauthLoading}
          className="h-10 w-full border border-input bg-background hover:bg-accent hover:text-accent-foreground gap-2"
        >
          {oauthLoading === 'facebook' ? (
            <span className="text-sm">Loading...</span>
          ) : (
            <>
              <svg className="w-5 h-5 flex-shrink-0" fill="#1877F2" viewBox="0 0 24 24">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
              </svg>
              <span className="text-sm font-medium">Facebook</span>
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => handleOAuthSignIn('twitter')}
          disabled={!!oauthLoading}
          className="h-10 w-full border border-input bg-background hover:bg-accent hover:text-accent-foreground gap-2"
        >
          {oauthLoading === 'twitter' ? (
            <span className="text-sm">Loading...</span>
          ) : (
            <>
              <svg className="w-5 h-5 flex-shrink-0" fill="#1DA1F2" viewBox="0 0 24 24">
                <path d="M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z" />
              </svg>
              <span className="text-sm font-medium">X (Twitter)</span>
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => handleOAuthSignIn('github')}
          disabled={!!oauthLoading}
          className="h-10 w-full border border-input bg-background hover:bg-accent hover:text-accent-foreground gap-2"
        >
          {oauthLoading === 'github' ? (
            <span className="text-sm">Loading...</span>
          ) : (
            <>
              <svg className="w-5 h-5 flex-shrink-0" fill="#181717" viewBox="0 0 24 24">
                <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
              </svg>
              <span className="text-sm font-medium">GitHub</span>
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => handleOAuthSignIn('apple')}
          disabled={!!oauthLoading}
          className="h-10 w-full border border-input bg-background hover:bg-accent hover:text-accent-foreground gap-2"
        >
          {oauthLoading === 'apple' ? (
            <span className="text-sm">Loading...</span>
          ) : (
            <>
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C1.79 15.25 2.18 8.62 5.62 6.28c1.34-1.08 2.49-.9 3.57-.84 1.23.07 2.35.56 3.17.56.78 0 2.07-.66 3.51-.56 1.44.11 2.48.65 3.28 1.55-2.84 1.74-2.46 5.3.57 6.48-.13.27-.23.55-.33.83-1.18-.35-2.31-.98-3.2-1.85zM12.03 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" fill="#808080"/>
              </svg>
              <span className="text-sm font-medium">Apple</span>
            </>
          )}
        </Button>
      </div>

      {/* Sign up link */}
      <div className="pt-4 text-center">
        <p className="text-sm text-foreground/60">
          Don&apos;t have an account?{' '}
          <Link
            href="/auth/register"
            className="font-semibold text-blue-600 hover:text-teal-600 transition-colors"
          >
            Create one
          </Link>
        </p>
      </div>
    </form>
  );
}
