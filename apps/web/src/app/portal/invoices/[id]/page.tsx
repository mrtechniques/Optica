'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface InvoiceDetail {
  id: string;
  invoiceNumber: string;
  status: string;
  issuedAt: string;
  taxableAmount: string;
  taxAmount: string;
  grandTotal: string;
  sale: { paymentStatus: string; paidAmount: string; balanceDue: string } | null;
}

function InvoiceDetailContent() {
  const params = useParams<{ id: string }>();
  const [inv, setInv] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<InvoiceDetail>(`/portal/invoices/${params.id}`)
      .then((res) => {
        if (active) setInv(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load invoice',
          );
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  return (
    <PortalShell
      title={inv ? `Invoice ${inv.invoiceNumber}` : 'Invoice Detail'}
      actions={
        <Link
          href="/portal/invoices"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs"
        >
          Back
        </Link>
      }
    >
      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : !inv ? (
        <div className="text-sm text-slate-500">Loading invoice...</div>
      ) : (
        <div className="max-w-lg space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <div className="flex justify-between">
            <span>Status</span>
            <strong>{inv.status}</strong>
          </div>
          <div className="flex justify-between">
            <span>Taxable Amount</span>
            <span>₹{inv.taxableAmount}</span>
          </div>
          <div className="flex justify-between">
            <span>Tax</span>
            <span>₹{inv.taxAmount}</span>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-2 font-bold">
            <span>Grand Total</span>
            <span>₹{inv.grandTotal}</span>
          </div>
          {inv.sale ? (
            <div className="flex justify-between text-xs text-slate-500">
              <span>Paid: ₹{inv.sale.paidAmount}</span>
              <span>Balance Due: ₹{inv.sale.balanceDue}</span>
            </div>
          ) : null}
        </div>
      )}
    </PortalShell>
  );
}

export default function PortalInvoiceDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <InvoiceDetailContent />
    </Suspense>
  );
}
