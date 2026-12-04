'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Search, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

export default function SalesHistoryPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['sales', 'list', search, status, paymentStatus],
    queryFn: () =>
      salesApi.listSales({
        search: search || undefined,
        status: status || undefined,
        paymentStatus: paymentStatus || undefined,
        limit: 50,
      }),
  });

  return (
    <WorkspaceShell
      title="Sales History"
      subtitle="Browse branch sales, payment statuses, and issued invoices."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'History' },
      ]}
      actions={
        <Link
          href="/organization/pos"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <ShoppingCart className="h-4 w-4" />
          New POS Sale
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sale #, customer name or phone..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="COMPLETED">Completed</option>
            <option value="VOIDED">Voided</option>
          </select>
          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Payment Statuses</option>
            <option value="PAID">Paid</option>
            <option value="PARTIAL">Partial</option>
            <option value="UNPAID">Unpaid</option>
            <option value="REFUNDED">Refunded</option>
          </select>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={error instanceof Error ? error.message : 'Failed to load sales'}
          />
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Sale #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/sales/${sale.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {sale.saleNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {sale.customer?.displayName ?? sale.walkInName ?? 'Walk-in'}
                    </td>
                    <td className="px-4 py-3">{sale.status}</td>
                    <td className="px-4 py-3">{sale.paymentStatus}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      ₹{Number(sale.grandTotal).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      ₹{Number(sale.balanceDue).toFixed(2)}
                    </td>
                    <td className="px-4 py-3">
                      {sale.invoices?.[0] ? (
                        <Link
                          href={`/organization/sales/invoices/${sale.invoices[0].id}`}
                          className="text-xs text-teal-700 hover:underline"
                        >
                          {sale.invoices[0].invoiceNumber}
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No sales found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}
