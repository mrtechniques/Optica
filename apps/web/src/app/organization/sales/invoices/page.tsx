'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

export default function InvoicesListPage() {
  const [search, setSearch] = useState('');
  const [invoiceType, setInvoiceType] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['sales', 'invoices', search, invoiceType],
    queryFn: () =>
      salesApi.listInvoices({
        search: search || undefined,
        invoiceType: invoiceType || undefined,
        limit: 50,
      }),
  });

  return (
    <WorkspaceShell
      title="Sales Invoices & Credit Notes"
      subtitle="Immutable GST tax invoices, bills of supply, retail invoices, and credit notes."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Invoices' },
      ]}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice # or sale #..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <select
            value={invoiceType}
            onChange={(e) => setInvoiceType(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Types</option>
            <option value="TAX_INVOICE">Tax Invoice</option>
            <option value="BILL_OF_SUPPLY">Bill of Supply</option>
            <option value="RETAIL_INVOICE">Retail Invoice</option>
            <option value="CREDIT_NOTE">Credit Note</option>
          </select>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Failed to load invoices'
            }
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
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">FY</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Tax</th>
                  <th className="px-4 py-3 text-right">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/sales/invoices/${inv.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {inv.invoiceNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{inv.invoiceType}</td>
                    <td className="px-4 py-3">{inv.financialYear}</td>
                    <td className="px-4 py-3">{inv.status}</td>
                    <td className="px-4 py-3 text-right">
                      ₹{Number(inv.taxAmount).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      ₹{Number(inv.grandTotal).toFixed(2)}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No invoices issued yet.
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
