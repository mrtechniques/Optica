'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

export default function QualityCheckQueuePage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['spectacle-orders', 'qc-queue'],
    queryFn: () =>
      spectacleOrdersApi.listOrders({ status: 'RECEIVED_FROM_LAB', limit: 50 }),
  });

  const passMutation = useMutation({
    mutationFn: (orderId: string) =>
      spectacleOrdersApi.recordInspection(orderId, {
        overallStatus: 'PASSED',
        checkItems: [
          {
            checkCode: 'LENS_POWER',
            checkLabel: 'Lens Power & Axis Verification',
            status: 'PASS',
          },
          {
            checkCode: 'SURFACE_COATING',
            checkLabel: 'Coating & Scratch Inspection',
            status: 'PASS',
          },
        ],
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['spectacle-orders', 'qc-queue'],
      });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'QC failed'),
  });

  return (
    <WorkspaceShell
      title="Quality Control Queue"
      subtitle="Verify received laboratory lenses against ordered optical specifications."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Spectacle Orders', href: '/organization/orders' },
        { label: 'Quality Check' },
      ]}
    >
      <div className="space-y-4">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error ? error.message : 'Failed to load QC queue')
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
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((ord) => (
                  <tr key={ord.id}>
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/orders/${ord.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {ord.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {ord.wearerCustomer?.displayName ??
                        ord.customer?.displayName ??
                        '—'}
                    </td>
                    <td className="px-4 py-3">{ord.status}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => passMutation.mutate(ord.id)}
                        className="rounded bg-teal-600 px-3 py-1 text-xs font-medium text-white hover:bg-teal-700"
                      >
                        Pass QC → Assembly
                      </button>
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No orders pending quality inspection.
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
