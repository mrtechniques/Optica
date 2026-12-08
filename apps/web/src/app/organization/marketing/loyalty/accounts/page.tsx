'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface AccountRow {
  id: string;
  accountNumber: string;
  pointsBalance: number;
  lifetimeEarned: number;
  customer: { displayName: string; customerNumber: string };
  tier: { name: string } | null;
}

export default function OrganizationLoyaltyAccountsPage() {
  const [items, setItems] = useState<AccountRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AccountRow[]>('/marketing/loyalty/accounts')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load accounts');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Customer Loyalty Accounts">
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
                <th className="px-4 py-3">Account #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Tier</th>
                <th className="px-4 py-3">Balance</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-2.5 font-mono">{a.accountNumber}</td>
                  <td className="px-4 py-2.5">{a.customer.displayName}</td>
                  <td className="px-4 py-2.5">{a.tier?.name ?? 'Standard'}</td>
                  <td className="px-4 py-2.5 font-bold">{a.pointsBalance}</td>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/organization/marketing/loyalty/accounts/${a.id}`}
                      className="rounded border border-slate-300 px-2 py-1"
                    >
                      Inspect
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
