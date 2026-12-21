'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface DashboardSummary {
  generatedAt: string;
  tenants: {
    totalOrganizations: number;
    activeOrganizations: number;
    suspendedOrganizations: number;
    trialOrganizations?: number;
    totalBranches: number;
    totalTenantUsers: number;
  };
  subscriptions?: {
    trial: number;
    active: number;
    expired: number;
    expiringSoon: number;
  };
  platform: {
    totalPlatformAdmins: number;
    activeSupportSessions: number;
    enabledModules?: number;
  };
  storage?: {
    usedBytes: number;
    fileCount: number;
  };
  activity: {
    invoicesLast30Days: number;
    patientsLast30Days: number;
    notificationsLast7Days: number;
    backgroundJobFailures24h?: number;
  };
  recentAuditLogs: Array<{
    id: string;
    actorEmail: string | null;
    actorRole: string | null;
    action: string;
    resourceType: string;
    organizationId: string | null;
    createdAt: string;
  }>;
}

export default function PlatformDashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    platformApiRequest<DashboardSummary>('/platform/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'));
  }, []);

  return (
    <PlatformShell
      title="Platform Executive Dashboard"
      subtitle="Live multi-tenant oversight, active infrastructure summary, and governance activity"
      actions={
        <Link
          href="/platform/organizations"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Manage Organizations
        </Link>
      }
    >
      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : !data ? (
        <div className="text-sm text-slate-500">Loading platform metrics...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                Total Organizations
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.tenants.totalOrganizations}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.tenants.activeOrganizations} active ·{' '}
                {data.tenants.suspendedOrganizations} suspended
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                Active Branches & Staff
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.tenants.totalBranches}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.tenants.totalTenantUsers} active tenant users
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                30d Platform Volume
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.activity.invoicesLast30Days}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                invoices · {data.activity.patientsLast30Days} patients
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                Governance &amp; Support
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.platform.totalPlatformAdmins}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                platform admins · {data.platform.activeSupportSessions} live support
                sessions · {data.platform.enabledModules ?? 0} modules enabled
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                Subscriptions Overview
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.subscriptions?.active ?? 0} Active
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.subscriptions?.trial ?? 0} trial ·{' '}
                {data.subscriptions?.expired ?? 0} expired ·{' '}
                {data.subscriptions?.expiringSoon ?? 0} expiring in 14d
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                Document Storage Usage
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {((data.storage?.usedBytes ?? 0) / (1024 * 1024)).toFixed(2)} MB
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.storage?.fileCount ?? 0} active stored files
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs font-medium text-slate-500">
                24h Background Job Failures
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.activity.backgroundJobFailures24h ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                notifications, exports &amp; data jobs
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Platform Audit Events
              </h2>
              <Link
                href="/platform/audit-logs"
                className="text-xs font-medium text-amber-600 hover:underline"
              >
                View all audit logs
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recentAuditLogs.length === 0 ? (
                <div className="p-4 text-sm text-slate-500">
                  No platform audit events recorded yet.
                </div>
              ) : (
                data.recentAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <div>
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {log.action}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {log.resourceType}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {log.actorEmail ?? 'system'} ({log.actorRole ?? 'N/A'}) ·{' '}
                      {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  );
}
