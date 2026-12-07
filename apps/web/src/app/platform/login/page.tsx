'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import {
  PlatformAuthSessionResponse,
  platformApiRequest,
  setPlatformTokens,
} from '@/lib/platform-api';

export default function PlatformLoginPage() {
  const router = useRouter();
  const [requiresBootstrap, setRequiresBootstrap] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    platformApiRequest<{ requiresBootstrap: boolean; adminCount: number }>(
      '/platform/auth/bootstrap-status',
      { skipAuth: true },
    )
      .then((res) => {
        setRequiresBootstrap(res.requiresBootstrap);
      })
      .catch(() => {
        setRequiresBootstrap(false);
      })
      .finally(() => setLoadingStatus(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const path = requiresBootstrap
        ? '/platform/auth/bootstrap'
        : '/platform/auth/login';
      const body = requiresBootstrap
        ? { email, fullName, password, bootstrapSecret }
        : { email, password };

      const session = await platformApiRequest<PlatformAuthSessionResponse>(
        path,
        {
          method: 'POST',
          body,
          skipAuth: true,
        },
      );

      setPlatformTokens(session.accessToken, session.refreshToken);
      router.replace('/platform/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">
              {requiresBootstrap
                ? 'Bootstrap Platform Super Admin'
                : 'OPTICA Platform Control'}
            </h1>
            <p className="text-xs text-slate-400">
              {requiresBootstrap
                ? 'Create the initial SUPER_ADMIN account using the server bootstrap secret.'
                : 'Sign in with a Platform Administrator account.'}
            </p>
          </div>
        </div>

        {loadingStatus ? (
          <div className="py-8 text-center text-sm text-slate-400">
            Checking platform initialization status...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            ) : null}

            {requiresBootstrap ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Platform Owner"
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            ) : null}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Platform Admin Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="superadmin@optica.in"
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            {requiresBootstrap ? (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Bootstrap Secret (PLATFORM_BOOTSTRAP_SECRET)
                </label>
                <input
                  type="password"
                  required
                  value={bootstrapSecret}
                  onChange={(e) => setBootstrapSecret(e.target.value)}
                  placeholder="Server bootstrap secret"
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              {submitting
                ? 'Authenticating...'
                : requiresBootstrap
                  ? 'Initialize Super Admin'
                  : 'Sign In to Platform'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
