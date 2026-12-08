'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface OrgPaymentRow {
  id: string;
  gateway: string;
  status: string;
  amount: string;
  providerOrderId: string | null;
  failureReason: string | null;
  createdAt: string;
}

export default function OrganizationSubscriptionPaymentsPage() {
  const [items, setItems] = useState<OrgPaymentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<OrgPaymentRow[]>('/subscriptions/payments')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load payments');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Subscription Payments">
      <div className="space-y-4 p-6">
        <h1 className="text-xl font-bold text-slate-900">Payment History</h1>
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Gateway</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Failure Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-mono">
                    {p.providerOrderId ?? '—'}
                  </td>
                  <td className="px-4 py-2.5">{p.gateway}</td>
                  <td className="px-4 py-2.5 font-semibold">₹{p.amount}</td>
                  <td className="px-4 py-2.5">{p.status}</td>
                  <td className="px-4 py-2.5 text-red-600">
                    {p.failureReason ?? '—'}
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
