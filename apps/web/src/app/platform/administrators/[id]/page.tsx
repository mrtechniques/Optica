'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { PLATFORM_ROLES } from '@optica/shared';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface AdminDetail {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  suspendedReason: string | null;
  sessions: Array<{
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    expiresAt: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
}

function AdminDetailContent() {
  const params = useParams<{ id: string }>();
  const adminId = params.id;

  const [admin, setAdmin] = useState<AdminDetail | null>(null);
  const [role, setRole] = useState('PLATFORM_VIEWER');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await platformApiRequest<AdminDetail>(
      `/platform/administrators/${adminId}`,
    );
    setAdmin(res);
    setRole(res.role);
  }, [adminId]);

  useEffect(() => {
    let active = true;
    platformApiRequest<AdminDetail>(`/platform/administrators/${adminId}`)
      .then((res) => {
        if (!active) return;
        setAdmin(res);
        setRole(res.role);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load admin');
      });
    return () => {
      active = false;
    };
  }, [adminId]);

  async function updateRole() {
    setBusy(true);
    setError(null);
    try {
      await platformApiRequest(`/platform/administrators/${adminId}/role`, {
        method: 'PATCH',
        body: { role },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus() {
    if (!admin) return;
    setBusy(true);
    setError(null);
    try {
      if (admin.status === 'ACTIVE') {
        await platformApiRequest(`/platform/administrators/${adminId}/suspend`, {
          method: 'POST',
          body: { reason: reason.trim() || 'Suspended by Super Admin' },
        });
      } else {
        await platformApiRequest(
          `/platform/administrators/${adminId}/reactivate`,
          { method: 'POST' },
        );
      }
      setReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusy(false);
    }
  }

  async function revokeSessions() {
    setBusy(true);
    setError(null);
    try {
      await platformApiRequest(
        `/platform/administrators/${adminId}/revoke-sessions`,
        { method: 'POST' },
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke sessions');
    } finally {
      setBusy(false);
    }
  }

  return (
    <PlatformShell
      title={admin ? admin.fullName : 'Administrator Detail'}
      subtitle={admin ? `${admin.email} · ${admin.role}` : 'Loading...'}
      actions={
        <Link
          href="/platform/administrators"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
        >
          Back
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!admin ? (
        <div className="text-sm text-slate-500">Loading administrator...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Role Assignment
              </h2>
              <div className="mt-3 flex gap-2">
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  {PLATFORM_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={updateRole}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white"
                >
                  Save Role
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Account & Session Control
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {admin.status === 'ACTIVE' ? (
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Suspension reason..."
                    className="min-w-48 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  onClick={toggleStatus}
                  className={`rounded-md px-3 py-2 text-xs font-semibold text-white ${
                    admin.status === 'ACTIVE' ? 'bg-red-600' : 'bg-emerald-600'
                  }`}
                >
                  {admin.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={revokeSessions}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Revoke All Sessions
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Recent Sessions
            </h2>
            <div className="space-y-2 text-xs">
              {admin.sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap justify-between rounded border border-slate-100 px-3 py-2"
                >
                  <div>
                    <span className="font-mono">{s.ipAddress ?? 'unknown'}</span> ·{' '}
                    <span className="text-slate-500">
                      {s.userAgent?.slice(0, 60) ?? 'N/A'}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    {s.revokedAt ? 'REVOKED' : 'ACTIVE'} ·{' '}
                    {new Date(s.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  );
}

export default function PlatformAdministratorDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading administrator...</div>}>
      <AdminDetailContent />
    </Suspense>
  );
}
