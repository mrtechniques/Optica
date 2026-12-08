'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface OrgInvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  planNameSnapshot: string;
  totalAmount: string;
  totalTaxAmount: string;
  issuedAt: string;
}

export default function OrganizationSubscriptionInvoicesPage() {
  const [items, setItems] = useState<OrgInvoiceRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<OrgInvoiceRow[]>('/subscriptions/invoices')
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
    <WorkspaceShell title="Subscription Invoices">
      <div className="space-y-4 p-6">
        <h1 className="text-xl font-bold text-slate-900">
          Subscription Invoices
        </h1>
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">GST</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((inv) => (
                <tr key={inv.id}>
                  <td className="px-4 py-2.5 font-mono font-semibold">
                    {inv.invoiceNumber}
                  </td>
                  <td className="px-4 py-2.5">{inv.planNameSnapshot}</td>
                  <td className="px-4 py-2.5">₹{inv.totalTaxAmount}</td>
                  <td className="px-4 py-2.5 font-semibold">₹{inv.totalAmount}</td>
                  <td className="px-4 py-2.5">{inv.status}</td>
                  <td className="px-4 py-2.5">
                    {new Date(inv.issuedAt).toLocaleDateString()}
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
