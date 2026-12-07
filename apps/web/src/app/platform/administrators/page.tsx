'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PLATFORM_ROLES } from '@optica/shared';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface AdminRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  lastLoginAt: string | null;
  _count: { sessions: number };
}

interface InviteRow {
  id: string;
  email: string;
  fullName: string;
  role: string;
  expiresAt: string;
}

export default function PlatformAdministratorsPage() {
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastInviteToken, setLastInviteToken] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<string>('PLATFORM_SUPPORT');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    const res = await platformApiRequest<{
      administrators: AdminRow[];
      pendingInvitations: InviteRow[];
    }>('/platform/administrators');
    setAdmins(res.administrators);
    setInvites(res.pendingInvitations);
  }, []);

  useEffect(() => {
    let active = true;
    platformApiRequest<{
      administrators: AdminRow[];
      pendingInvitations: InviteRow[];
    }>('/platform/administrators')
      .then((res) => {
        if (!active) return;
        setAdmins(res.administrators);
        setInvites(res.pendingInvitations);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load administrators',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setLastInviteToken(null);
    try {
      const res = await platformApiRequest<{ inviteToken: string }>(
        '/platform/administrators/invite',
        {
          method: 'POST',
          body: { email, fullName, role },
        },
      );
      setLastInviteToken(res.inviteToken);
      setEmail('');
      setFullName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send invite');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PlatformShell
      title="Platform Administrators"
      subtitle="Manage SaaS control-plane staff, roles, and active sessions"
    >
      <div className="space-y-6">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {lastInviteToken ? (
          <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
            <div className="font-semibold">Invitation created. One-time invite token:</div>
            <div className="mt-1 break-all font-mono">{lastInviteToken}</div>
          </div>
        ) : null}

        <form
          onSubmit={handleInvite}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input
            required
            type="email"
            placeholder="Admin Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            {PLATFORM_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            {submitting ? 'Inviting...' : 'Invite Admin'}
          </button>
        </form>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Administrator</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Active Sessions</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {admins.map((admin) => (
                <tr key={admin.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">
                      {admin.fullName}
                    </div>
                    <div className="text-xs text-slate-500">{admin.email}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{admin.role}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        admin.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {admin.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">{admin._count.sessions}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {admin.lastLoginAt
                      ? new Date(admin.lastLoginAt).toLocaleString()
                      : 'Never'}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/platform/administrators/${admin.id}`}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Manage
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {invites.length > 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold text-slate-900">
              Pending Invitations
            </h2>
            <div className="space-y-2 text-xs">
              {invites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex justify-between rounded border border-slate-100 px-3 py-2"
                >
                  <span>
                    {inv.fullName} ({inv.email}) — <strong>{inv.role}</strong>
                  </span>
                  <span className="text-slate-500">
                    Expires {new Date(inv.expiresAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </PlatformShell>
  );
}
