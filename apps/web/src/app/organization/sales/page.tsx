'use client';

import { useQuery } from '@tanstack/react-query';
import {
  CreditCard,
  FileText,
  History,
  Loader2,
  Receipt,
  RotateCcw,
  ShoppingCart,
} from 'lucide-react';
import Link from 'next/link';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

export default function SalesDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['sales', 'reports', 'summary'],
    queryFn: () => salesApi.getReportsSummary(),
  });

  const navCards = [
    {
      title: 'POS Terminal',
      description: 'Barcode scanning, retail billing, split payments',
      href: '/organization/pos',
      icon: ShoppingCart,
    },
    {
      title: 'Sales History',
      description: 'View completed bills, credit balances, and voided sales',
      href: '/organization/sales/history',
      icon: History,
    },
    {
      title: 'Quotations',
      description: 'Create estimates and convert accepted quotes to sales',
      href: '/organization/sales/quotations',
      icon: FileText,
    },
    {
      title: 'Invoices & Credit Notes',
      description: 'GST tax invoices, bills of supply, printable & PDF views',
      href: '/organization/sales/invoices',
      icon: Receipt,
    },
    {
      title: 'Returns & Exchanges',
      description: 'Process customer returns, restock items, and issue refunds',
      href: '/organization/sales/returns',
      icon: RotateCcw,
    },
    {
      title: 'Payments Ledger',
      description: 'Track cash, UPI, card, and bank transfer collections',
      href: '/organization/sales/payments',
      icon: CreditCard,
    },
  ];

  return (
    <WorkspaceShell
      title="Sales & Billing"
      subtitle="Live retail POS revenue, GST tax breakdown, collections, and credit outstanding."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales' },
      ]}
      actions={
        <Link
          href="/organization/pos"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <ShoppingCart className="h-4 w-4" />
          Open POS Terminal
        </Link>
      }
    >
      <div className="space-y-6">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Unable to load sales summary'
            }
          />
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          data && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium uppercase text-slate-500">
                    Gross Revenue ({data.totalSalesCount} sales)
                  </p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    ₹{Number(data.grossRevenue).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium uppercase text-slate-500">
                    Total Collected
                  </p>
                  <p className="mt-2 text-2xl font-bold text-emerald-700">
                    ₹{Number(data.totalCollected).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium uppercase text-slate-500">
                    Credit Outstanding
                  </p>
                  <p className="mt-2 text-2xl font-bold text-amber-700">
                    ₹{Number(data.creditOutstanding).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-medium uppercase text-slate-500">
                    GST Collected
                  </p>
                  <p className="mt-2 text-2xl font-bold text-slate-900">
                    ₹{Number(data.totalTaxCollected).toFixed(2)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    CGST ₹{Number(data.cgstCollected).toFixed(2)} • SGST ₹
                    {Number(data.sgstCollected).toFixed(2)} • IGST ₹
                    {Number(data.igstCollected).toFixed(2)}
                  </p>
                </div>
              </div>

              {data.paymentBreakdown.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <h2 className="text-sm font-semibold text-slate-900 mb-3">
                    Payment Method Breakdown
                  </h2>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {data.paymentBreakdown.map((row) => (
                      <div
                        key={row.paymentMethod}
                        className="rounded-lg border border-slate-100 bg-slate-50 p-3"
                      >
                        <p className="text-xs font-medium text-slate-500">
                          {row.paymentMethod} ({row.count})
                        </p>
                        <p className="mt-1 text-base font-semibold text-slate-900">
                          ₹{Number(row.totalAmount).toFixed(2)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {navCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-teal-300 hover:shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-teal-50 p-2.5 text-teal-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-500">{card.description}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </WorkspaceShell>
  );
}
