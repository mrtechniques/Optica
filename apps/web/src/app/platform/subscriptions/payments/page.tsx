'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface PaymentRow {
  id: string;
  gateway: string;
  status: string;
  isSandbox: boolean;
  amount: string;
  currencyCode: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  createdAt: string;
  organization: { id: string; name: string };
}

export default function PlatformSubscriptionPaymentsPage() {
  const [items, setItems] = useState<PaymentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    platformApiRequest<PaymentRow[]>('/platform/subscriptions/payments')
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
    <PlatformShell
      title="Platform Subscription Payments"
      subtitle="Gateway orders, captured payments, and sandbox/live status"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Organization</th>
              <th className="px-4 py-3">Gateway</th>
              <th className="px-4 py-3">Order ID</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5">{p.organization.name}</td>
                <td className="px-4 py-2.5 font-mono">
                  {p.gateway} {p.isSandbox ? '(SANDBOX)' : ''}
                </td>
                <td className="px-4 py-2.5 font-mono">
                  {p.providerOrderId ?? '—'}
                </td>
                <td className="px-4 py-2.5 font-semibold">₹{p.amount}</td>
                <td className="px-4 py-2.5">{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PlatformShell>
  );
}
