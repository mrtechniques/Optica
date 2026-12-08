'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface PaymentRow {
  id: string;
  paymentNumber: string;
  paymentMethod: string;
  amount: string;
  status: string;
  paidAt: string;
}

export default function PortalPaymentsPage() {
  const [items, setItems] = useState<PaymentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<PaymentRow[]>('/portal/payments')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load payments',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell title="Payment History">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Payment #</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-mono font-semibold">
                  {p.paymentNumber}
                </td>
                <td className="px-4 py-2.5">{p.paymentMethod}</td>
                <td className="px-4 py-2.5 font-semibold">₹{p.amount}</td>
                <td className="px-4 py-2.5">{p.status}</td>
                <td className="px-4 py-2.5">
                  {new Date(p.paidAt).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalShell>
  );
}
