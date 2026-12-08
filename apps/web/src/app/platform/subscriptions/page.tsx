'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface BillingDashboard {
  subscriptionsByStatus: Record<string, number>;
  revenue: {
    estimatedMrr: string;
    estimatedArr: string;
    collectedCashTotal: string;
    capturedPaymentsCount: number;
    outstandingInvoicedTotal: string;
    outstandingInvoicesCount: number;
    failedPaymentsCount: number;
    refundedTotal: string;
  };
}

export default function PlatformSubscriptionsDashboardPage() {
  const [data, setData] = useState<BillingDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    platformApiRequest<BillingDashboard>('/platform/subscriptions/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load billing');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PlatformShell
      title="SaaS Subscriptions & Billing"
      subtitle="Recognized recurring estimates, collected cash, invoices, and plan governance"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/platform/subscriptions/plans"
            className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
          >
            Plans
          </Link>
          <Link
            href="/platform/subscriptions/invoices"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Invoices
          </Link>
          <Link
            href="/platform/subscriptions/payments"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Payments
          </Link>
          <Link
            href="/platform/subscriptions/refunds"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Refunds
          </Link>
          <Link
            href="/platform/subscriptions/settings"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Billing Settings
          </Link>
          <Link
            href="/platform/subscriptions/analytics"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Analytics
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!data ? (
        <div className="text-sm text-slate-500">Loading billing overview...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Estimated MRR</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                ₹{data.revenue.estimatedMrr}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                ARR: ₹{data.revenue.estimatedArr}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Collected Cash</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">
                ₹{data.revenue.collectedCashTotal}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.revenue.capturedPaymentsCount} captured payments
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Outstanding Invoiced</div>
              <div className="mt-1 text-2xl font-bold text-amber-700">
                ₹{data.revenue.outstandingInvoicedTotal}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.revenue.outstandingInvoicesCount} open invoices
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Refunds & Failures</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                ₹{data.revenue.refundedTotal}
              </div>
              <div className="mt-1 text-xs text-red-600">
                {data.revenue.failedPaymentsCount} failed payments
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Subscriptions by Status
            </h2>
            <div className="flex flex-wrap gap-3 text-xs">
              {Object.entries(data.subscriptionsByStatus).map(([status, count]) => (
                <div
                  key={status}
                  className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <span className="font-mono font-semibold">{status}</span>:{' '}
                  <span>{count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  );
}
