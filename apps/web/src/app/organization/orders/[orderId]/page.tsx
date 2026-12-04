'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

function SpectacleOrderDetailInner() {
  const { orderId } = useParams<{ orderId: string }>();
  const queryClient = useQueryClient();
  const [labId, setLabId] = useState('');
  const [pdValue, setPdValue] = useState('62');
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: order, isLoading, error } = useQuery({
    queryKey: ['spectacle-orders', 'detail', orderId],
    queryFn: () => spectacleOrdersApi.getOrder(orderId),
    enabled: Boolean(orderId),
  });

  const { data: labs } = useQuery({
    queryKey: ['laboratories', 'active'],
    queryFn: () => spectacleOrdersApi.listLaboratories({ status: 'ACTIVE' }),
  });

  const addLensMutation = useMutation({
    mutationFn: () =>
      spectacleOrdersApi.addLens(orderId, {
        eye: 'OU',
        lensCategory: 'SINGLE_VISION',
        lensMaterial: 'CR-39',
        refractiveIndex: '1.56',
        coating: 'Anti-Reflective + UV',
        blueFilter: true,
        labId: labId || null,
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['spectacle-orders', 'detail', orderId],
      });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Failed to add lens'),
  });

  const addPdMutation = useMutation({
    mutationFn: () =>
      spectacleOrdersApi.addMeasurement(orderId, {
        eye: 'OU',
        measurementCode: 'BINOCULAR_PD',
        measurementValue: pdValue,
        unit: 'mm',
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['spectacle-orders', 'detail', orderId],
      });
    },
    onError: (err) =>
      setActionError(
        err instanceof Error ? err.message : 'Failed to save measurement',
      ),
  });

  const createLabOrderMutation = useMutation({
    mutationFn: () =>
      spectacleOrdersApi.createLabOrder({
        orderId,
        labId,
      }),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['spectacle-orders', 'detail', orderId],
      });
    },
    onError: (err) =>
      setActionError(
        err instanceof Error ? err.message : 'Failed to create lab order',
      ),
  });

  return (
    <WorkspaceShell
      title={order ? `Order ${order.orderNumber}` : 'Spectacle Order'}
      subtitle="Frame selection, lens configuration, measurements, lab dispatch, QC, and delivery."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Spectacle Orders', href: '/organization/orders' },
        { label: order?.orderNumber ?? 'Detail' },
      ]}
    >
      <div className="space-y-6">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error ? error.message : 'Unable to load order')
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          order && (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Order Status</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {order.status}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Customer / Wearer</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {order.wearerCustomer?.displayName ??
                      order.customer?.displayName ??
                      '—'}
                  </p>
                  {order.patient && (
                    <p className="text-xs text-slate-500">
                      Patient: {order.patient.patientNumber}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Prescription Snapshot</p>
                  <p className="mt-1 text-sm font-medium text-slate-900">
                    {order.prescriptionSnapshot
                      ? `Captured (${String(order.prescriptionSnapshot.sourceType)})`
                      : 'None / Masked'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Lens Configurations ({order.lensConfigurations.length})
                  </h3>
                  {order.lensConfigurations.map((l) => (
                    <div
                      key={String(l.id)}
                      className="rounded border border-slate-100 p-2.5 text-xs"
                    >
                      <strong>{String(l.eye)}</strong> •{' '}
                      {String(l.lensCategory)} • {String(l.lensMaterial ?? '')}{' '}
                      {String(l.coating ?? '')}
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <select
                      value={labId}
                      onChange={(e) => setLabId(e.target.value)}
                      className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    >
                      <option value="">Select Laboratory...</option>
                      {(labs?.items ?? []).map((lab) => (
                        <option key={lab.id} value={lab.id}>
                          {lab.name} ({lab.laboratoryCode})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => addLensMutation.mutate()}
                      className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      + Add Single Vision Lens
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Fitting Measurements ({order.fittingMeasurements.length})
                  </h3>
                  {order.fittingMeasurements.map((m) => (
                    <div
                      key={String(m.id)}
                      className="rounded border border-slate-100 p-2.5 text-xs"
                    >
                      {String(m.measurementCode)}: {String(m.measurementValue)}{' '}
                      {String(m.unit)} (v{String(m.version)})
                    </div>
                  ))}
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={pdValue}
                      onChange={(e) => setPdValue(e.target.value)}
                      className="w-24 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => addPdMutation.mutate()}
                      className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Save Binocular PD
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Outsourced Laboratory Orders ({order.laboratoryOrders.length})
                  </h3>
                  <button
                    type="button"
                    disabled={!labId || createLabOrderMutation.isPending}
                    onClick={() => createLabOrderMutation.mutate()}
                    className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    Create Lab Order
                  </button>
                </div>
                {order.laboratoryOrders.map((lo) => (
                  <div
                    key={lo.id}
                    className="flex items-center justify-between rounded border border-slate-100 p-3 text-sm"
                  >
                    <div>
                      <Link
                        href={`/organization/lab-orders/${lo.id}`}
                        className="font-medium text-teal-700 hover:underline"
                      >
                        {lo.labOrderNumber}
                      </Link>
                      <span className="ml-2 text-xs text-slate-500">
                        {lo.laboratory.name}
                      </span>
                    </div>
                    <span className="text-xs font-medium">{lo.status}</span>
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

export default function SpectacleOrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <SpectacleOrderDetailInner />
    </Suspense>
  );
}
