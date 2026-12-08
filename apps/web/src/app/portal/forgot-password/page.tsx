'use client';

import Link from 'next/link';
import { useState } from 'react';
import { portalApiRequest } from '@/lib/portal-api';

export default function PortalForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await portalApiRequest('/portal/auth/forgot-password', {
        method: 'POST',
        body: { email },
        skipAuth: true,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Forgot Password</h1>
        {error ? (
          <div className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        {done ? (
          <div className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            If your email is registered, a password reset link has been issued.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <input
              type="email"
              required
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Send Reset Link
            </button>
          </form>
        )}
        <div className="mt-4 text-center text-xs">
          <Link href="/portal/login" className="text-sky-600 hover:underline">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
