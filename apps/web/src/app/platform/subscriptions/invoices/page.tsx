'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  planNameSnapshot: string;
  totalAmount: string;
  totalTaxAmount: string;
  currencyCode: string;
  issuedAt: string;
  organization: { id: string; name: string };
}

export default function PlatformSubscriptionInvoicesPage() {
  const [items, setItems] = useState<InvoiceRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    platformApiRequest<InvoiceRow[]>('/platform/subscriptions/invoices')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load invoices');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PlatformShell
      title="Platform Subscription Invoices"
      subtitle="Immutable SaaS billing invoices and credit notes (separate from tenant accounting)"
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
              <th className="px-4 py-3">Invoice #</th>
              <th className="px-4 py-3">Organization</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Tax</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((inv) => (
              <tr key={inv.id}>
                <td className="px-4 py-2.5 font-mono font-semibold">
                  {inv.invoiceNumber}
                </td>
                <td className="px-4 py-2.5">{inv.organization.name}</td>
                <td className="px-4 py-2.5">{inv.planNameSnapshot}</td>
                <td className="px-4 py-2.5">₹{inv.totalTaxAmount}</td>
                <td className="px-4 py-2.5 font-semibold">₹{inv.totalAmount}</td>
                <td className="px-4 py-2.5">{inv.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PlatformShell>
  );
}
