'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  status: string;
  grandTotal: string;
  issuedAt: string;
}

export default function PortalInvoicesPage() {
  const [items, setItems] = useState<InvoiceRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<InvoiceRow[]>('/portal/invoices')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load invoices',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell title="My Invoices" subtitle="View your optical shop tax invoices">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No invoices found.
          </div>
        ) : (
          items.map((inv) => (
            <Link
              key={inv.id}
              href={`/portal/invoices/${inv.id}`}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div>
                <div className="font-mono text-sm font-bold">
                  {inv.invoiceNumber}
                </div>
                <div className="text-xs text-slate-500">
                  {new Date(inv.issuedAt).toLocaleDateString()} · {inv.status}
                </div>
              </div>
              <div className="text-sm font-bold">₹{inv.grandTotal}</div>
            </Link>
          ))
        )}
      </div>
    </PortalShell>
  );
}
