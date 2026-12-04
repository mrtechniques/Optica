'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

function LabOrderDetailInner() {
  const { labOrderId } = useParams<{ labOrderId: string }>();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: lo, isLoading, error } = useQuery({
    queryKey: ['lab-orders', 'detail', labOrderId],
    queryFn: () => spectacleOrdersApi.getLabOrder(labOrderId),
    enabled: Boolean(labOrderId),
  });

  const dispatchMutation = useMutation({
    mutationFn: () => spectacleOrdersApi.dispatchLabOrder(labOrderId),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['lab-orders', 'detail', labOrderId],
      });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Dispatch failed'),
  });

  const receiveMutation = useMutation({
    mutationFn: () => {
      const items = (lo?.items ?? []).map((item) => ({
        laboratoryOrderItemId: String(item.id),
        receivedQuantity: Number(item.quantity) - Number(item.receivedQuantity ?? 0),
        rejectedQuantity: 0,
      }));
      return spectacleOrdersApi.receiveLabOrder(labOrderId, { items });
    },
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['lab-orders', 'detail', labOrderId],
      });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Receive failed'),
  });

  return (
    <WorkspaceShell
      title={lo ? `Lab Order ${lo.labOrderNumber}` : 'Lab Order Detail'}
      subtitle="Frozen optical specifications, dispatch status, and receipt log."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Lab Orders', href: '/organization/lab-orders' },
        { label: lo?.labOrderNumber ?? 'Detail' },
      ]}
      actions={
        lo && ['DRAFT', 'READY_TO_DISPATCH'].includes(lo.status) ? (
          <button
            type="button"
            disabled={dispatchMutation.isPending}
            onClick={() => dispatchMutation.mutate()}
            className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            Dispatch to Lab
          </button>
        ) : lo &&
          ['DISPATCHED', 'PROCESSING', 'COMPLETED', 'PARTIALLY_RECEIVED'].includes(
            lo.status,
          ) ? (
          <button
            type="button"
            disabled={receiveMutation.isPending}
            onClick={() => receiveMutation.mutate()}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Receive All Items
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error ? error.message : 'Unable to load lab order')
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          lo && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <p className="font-semibold text-slate-900">
                  {lo.laboratory.name} ({lo.laboratory.laboratoryCode})
                </p>
                <p className="text-sm text-slate-600">
                  Status: {lo.status} • Spectacle Order:{' '}
                  {lo.spectacleOrder.orderNumber}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Status History
                </h3>
                {(lo.history ?? []).map((h) => (
                  <div
                    key={String(h.id)}
                    className="flex justify-between border-b border-slate-100 py-2 text-xs"
                  >
                    <span>
                      {String(h.action)} → <strong>{String(h.newStatus)}</strong>
                    </span>
                    <span className="text-slate-500">
                      {String(h.createdAt).slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function LabOrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <LabOrderDetailInner />
    </Suspense>
  );
}
