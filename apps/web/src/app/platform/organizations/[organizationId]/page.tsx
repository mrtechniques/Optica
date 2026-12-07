'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface OrgDetail {
  id: string;
  name: string;
  legalName: string;
  slug: string;
  gstin: string | null;
  status: string;
  suspendedAt: string | null;
  suspendedReason: string | null;
  platformNotes: string | null;
  branches: Array<{
    id: string;
    name: string;
    code: string;
    isPrimary: boolean;
    isActive: boolean;
    city: string | null;
    state: string | null;
  }>;
  statusHistory: Array<{
    id: string;
    previousStatus: string;
    newStatus: string;
    reason: string;
    changedByEmail: string | null;
    createdAt: string;
  }>;
  _count: {
    memberships: number;
    customers: number;
    patients: number;
    salesInvoices: number;
    appointments: number;
    spectacleOrders: number;
  };
}

function OrganizationDetailContent() {
  const params = useParams<{ organizationId: string }>();
  const organizationId = params.organizationId;

  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const data = await platformApiRequest<OrgDetail>(
      `/platform/organizations/${organizationId}`,
    );
    setOrg(data);
  }, [organizationId]);

  useEffect(() => {
    let active = true;
    platformApiRequest<OrgDetail>(`/platform/organizations/${organizationId}`)
      .then((data) => {
        if (active) setOrg(data);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load organization',
          );
      });
    return () => {
      active = false;
    };
  }, [organizationId]);

  async function handleStatusChange(action: 'suspend' | 'reactivate') {
    if (reason.trim().length < 5) {
      setError('Please enter a reason (at least 5 characters)');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await platformApiRequest(
        `/platform/organizations/${organizationId}/${action}`,
        {
          method: 'POST',
          body: { reason: reason.trim() },
        },
      );
      setReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <PlatformShell
      title={org ? org.name : 'Organization Detail'}
      subtitle={org ? `${org.legalName} · ${org.slug}` : 'Loading tenant...'}
      actions={
        <div className="flex gap-2">
          <Link
            href={`/platform/organizations/${organizationId}/modules`}
            className="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
          >
            Module Entitlements
          </Link>
          <Link
            href="/platform/organizations"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!org ? (
        <div className="text-sm text-slate-500">Loading organization...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Tenant Status</div>
              <div className="mt-1 text-lg font-bold">{org.status}</div>
              {org.suspendedReason ? (
                <div className="mt-1 text-xs text-red-600">
                  Reason: {org.suspendedReason}
                </div>
              ) : null}
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">GSTIN & Footprint</div>
              <div className="mt-1 font-mono text-sm font-semibold">
                {org.gstin ?? 'Non-GST / Unset'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {org.branches.length} branches · {org._count.memberships} users
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Operational Volume</div>
              <div className="mt-1 text-sm font-semibold">
                {org._count.salesInvoices} invoices · {org._count.patients} patients
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {org._count.appointments} appointments · {org._count.spectacleOrders}{' '}
                Rx orders
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Lifecycle Governance (Suspend / Reactivate)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Suspending preserves all tenant accounting, clinical, and customer data.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mandatory audit reason (min 5 characters)..."
                className="min-w-72 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              {org.status === 'ACTIVE' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('suspend')}
                  className="rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  Suspend Organization
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleStatusChange('reactivate')}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  Reactivate Organization
                </button>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Status History
            </h2>
            <div className="space-y-2">
              {org.statusHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between rounded border border-slate-100 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">
                      {item.previousStatus} → {item.newStatus}
                    </span>
                    <span className="ml-2 text-slate-600">{item.reason}</span>
                  </div>
                  <div className="text-slate-500">
                    {item.changedByEmail ?? 'system'} ·{' '}
                    {new Date(item.createdAt).toLocaleString()}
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

export default function PlatformOrganizationDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading organization...</div>}>
      <OrganizationDetailContent />
    </Suspense>
  );
}
