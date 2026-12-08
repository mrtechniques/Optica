'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface LedgerRow {
  id: string;
  transactionType: string;
  pointsCredited: number;
  pointsDebited: number;
  description: string | null;
  createdAt: string;
}

export default function PortalLoyaltyPointsPage() {
  const [items, setItems] = useState<LedgerRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<LedgerRow[]>('/portal/loyalty/points')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load points');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell title="Points Ledger History">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Credit</th>
              <th className="px-4 py-3">Debit</th>
              <th className="px-4 py-3">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((row) => (
              <tr key={row.id}>
                <td className="px-4 py-2.5">
                  {new Date(row.createdAt).toLocaleDateString()}
                </td>
                <td className="px-4 py-2.5 font-mono">{row.transactionType}</td>
                <td className="px-4 py-2.5 text-emerald-700">
                  {row.pointsCredited > 0 ? `+${row.pointsCredited}` : '—'}
                </td>
                <td className="px-4 py-2.5 text-red-600">
                  {row.pointsDebited > 0 ? `-${row.pointsDebited}` : '—'}
                </td>
                <td className="px-4 py-2.5">{row.description ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalShell>
  );
}
