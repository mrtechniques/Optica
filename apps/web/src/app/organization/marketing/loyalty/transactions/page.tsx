'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface TxRow {
  id: string;
  transactionType: string;
  pointsCredited: number;
  pointsDebited: number;
  description: string | null;
  createdAt: string;
}

export default function OrganizationLoyaltyTransactionsPage() {
  const [items, setItems] = useState<TxRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<TxRow[]>('/marketing/loyalty/transactions')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load transactions',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Loyalty Ledger Transactions">
      <div className="p-6">
        {error ? (
          <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Credited</th>
                <th className="px-4 py-3">Debited</th>
                <th className="px-4 py-3">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2">
                    {new Date(t.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2 font-mono">{t.transactionType}</td>
                  <td className="px-4 py-2 text-emerald-700">
                    {t.pointsCredited}
                  </td>
                  <td className="px-4 py-2 text-red-600">{t.pointsDebited}</td>
                  <td className="px-4 py-2">{t.description ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
