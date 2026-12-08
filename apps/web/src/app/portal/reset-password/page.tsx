'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { portalApiRequest } from '@/lib/portal-api';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await portalApiRequest('/portal/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword },
        skipAuth: true,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Reset Password</h1>
        {error ? (
          <div className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        {done ? (
          <div className="mt-4 space-y-3">
            <div className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              Password reset successfully.
            </div>
            <Link
              href="/portal/login"
              className="block text-center text-xs text-sky-600 hover:underline"
            >
              Sign in with new password
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <input
              required
              placeholder="Reset Token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New Password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Reset Password
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function PortalResetPasswordPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
