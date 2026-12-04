'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

export default function LaboratoryOrdersListPage() {
  const [status, setStatus] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['lab-orders', 'list', status],
    queryFn: () =>
      spectacleOrdersApi.listLabOrders({
        status: status || undefined,
        limit: 50,
      }),
  });

  return (
    <WorkspaceShell
      title="Laboratory Orders"
      subtitle="Outsourced lens job dispatch, status tracking, and branch receipts."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Spectacle Orders', href: '/organization/orders' },
        { label: 'Lab Orders' },
      ]}
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="READY_TO_DISPATCH">Ready to Dispatch</option>
            <option value="DISPATCHED">Dispatched</option>
            <option value="PROCESSING">Processing</option>
            <option value="PARTIALLY_RECEIVED">Partially Received</option>
            <option value="RECEIVED">Received</option>
          </select>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Failed to load laboratory orders'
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
                  <th className="px-4 py-3">Lab Order #</th>
                  <th className="px-4 py-3">Laboratory</th>
                  <th className="px-4 py-3">Spectacle Order</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expected Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((lo) => (
                  <tr key={lo.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/lab-orders/${lo.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {lo.labOrderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{lo.laboratory.name}</td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/organization/orders/${lo.spectacleOrder.id}`}
                        className="text-slate-700 hover:underline"
                      >
                        {lo.spectacleOrder.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{lo.status}</td>
                    <td className="px-4 py-3">
                      {lo.expectedReturnDate
                        ? lo.expectedReturnDate.slice(0, 10)
                        : '—'}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No laboratory orders found.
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
