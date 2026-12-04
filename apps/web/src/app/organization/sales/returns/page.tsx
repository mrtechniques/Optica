'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

export default function SalesReturnsListPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['sales', 'returns', search, status],
    queryFn: () =>
      salesApi.listReturns({
        search: search || undefined,
        status: status || undefined,
        limit: 50,
      }),
  });

  return (
    <WorkspaceShell
      title="Sales Returns & Refunds"
      subtitle="Manage customer returns, inventory restocking, credit notes, and refunds."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Returns' },
      ]}
      actions={
        <Link
          href="/organization/sales/returns/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          New Return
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
              placeholder="Search return # or sale #..."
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
            <option value="APPROVED">Approved</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Failed to load returns'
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
                  <th className="px-4 py-3">Return #</th>
                  <th className="px-4 py-3">Sale #</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Return Total</th>
                  <th className="px-4 py-3 text-right">Refunded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((ret) => (
                  <tr key={ret.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/sales/returns/${ret.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {ret.returnNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{ret.sale.saleNumber}</td>
                    <td className="px-4 py-3">{ret.reason}</td>
                    <td className="px-4 py-3">{ret.status}</td>
                    <td className="px-4 py-3 text-right font-medium">
                      ₹{Number(ret.totalReturnAmount).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      ₹{Number(ret.refundedAmount).toFixed(2)}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No sales returns found.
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
