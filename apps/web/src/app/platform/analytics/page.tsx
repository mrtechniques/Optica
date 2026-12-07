'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface PlatformAnalyticsData {
  moduleAdoption: Array<{
    moduleKey: string;
    enabledCount: number;
    disabledCount: number;
  }>;
  topOrganizations: Array<{
    id: string;
    name: string;
    status: string;
    branches: number;
    users: number;
    invoices: number;
    appointments: number;
  }>;
}

export default function PlatformAnalyticsPage() {
  const [data, setData] = useState<PlatformAnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    platformApiRequest<PlatformAnalyticsData>('/platform/analytics')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'));
  }, []);

  return (
    <PlatformShell
      title="SaaS Platform Analytics"
      subtitle="Cross-tenant module adoption and organization activity footprint"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!data ? (
        <div className="text-sm text-slate-500">Loading analytics...</div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Module Adoption Across Tenants
            </h2>
            <div className="space-y-2 text-xs">
              {data.moduleAdoption.map((m) => (
                <div
                  key={m.moduleKey}
                  className="flex items-center justify-between rounded border border-slate-100 px-3 py-2"
                >
                  <span className="font-mono font-semibold">{m.moduleKey}</span>
                  <span>
                    {m.enabledCount} enabled · {m.disabledCount} disabled
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Tenant Activity Footprint
            </h2>
            <div className="space-y-2 text-xs">
              {data.topOrganizations.map((org) => (
                <div
                  key={org.id}
                  className="flex items-center justify-between rounded border border-slate-100 px-3 py-2"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{org.name}</div>
                    <div className="text-slate-500">{org.status}</div>
                  </div>
                  <div className="text-right text-slate-600">
                    {org.branches} branches · {org.users} staff · {org.invoices}{' '}
                    invoices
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
