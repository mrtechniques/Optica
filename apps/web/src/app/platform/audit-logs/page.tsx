'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface AuditLogItem {
  id: string;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  organizationId: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export default function PlatformAuditLogsPage() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ limit: '50' });
    if (actionFilter.trim()) params.set('action', actionFilter.trim());
    platformApiRequest<{ items: AuditLogItem[] }>(
      `/platform/audit-logs?${params.toString()}`,
    )
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load audit logs',
          );
      });
    return () => {
      active = false;
    };
  }, [actionFilter]);

  return (
    <PlatformShell
      title="Platform Audit Logs"
      subtitle="Append-only security and governance trail across all platform actions"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="mb-4">
        <input
          type="text"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder="Filter by action (e.g. PLATFORM_ORG_SUSPENDED)..."
          className="w-80 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        />
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Resource</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((log) => (
              <tr key={log.id}>
                <td className="px-4 py-2.5 text-slate-500">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
                <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                  {log.action}
                </td>
                <td className="px-4 py-2.5">
                  {log.actorEmail ?? 'system'} ({log.actorRole ?? 'N/A'})
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-600">
                  {log.resourceType}
                  {log.resourceId ? ` · ${log.resourceId.slice(0, 8)}` : ''}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-500">
                  {log.ipAddress ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PlatformShell>
  );
}
