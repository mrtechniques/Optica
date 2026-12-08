'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface OrderDetail {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  portalStage: { step: number; label: string };
  branch: { name: string };
  frameSelection: {
    frameBrandSnapshot: string | null;
    modelSnapshot: string;
    colour: string | null;
  } | null;
  warranties: Array<{
    id: string;
    coverageType: string;
    expiryDate: string;
    status: string;
  }>;
}

function OrderDetailContent() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<OrderDetail>(`/portal/orders/${params.id}`)
      .then((res) => {
        if (active) setOrder(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load order');
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  return (
    <PortalShell
      title={order ? `Order ${order.orderNumber}` : 'Order Tracking'}
      actions={
        <Link
          href="/portal/orders"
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
      ) : !order ? (
        <div className="text-sm text-slate-500">Loading order details...</div>
      ) : (
        <div className="max-w-2xl space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <div>
            <strong>Stage:</strong> {order.portalStage.label} (Step{' '}
            {order.portalStage.step}/9)
          </div>
          <div>
            <strong>Branch:</strong> {order.branch.name}
          </div>
          {order.frameSelection ? (
            <div>
              <strong>Frame:</strong> {order.frameSelection.frameBrandSnapshot}{' '}
              {order.frameSelection.modelSnapshot} ({order.frameSelection.colour})
            </div>
          ) : null}
          {order.warranties.length > 0 ? (
            <div className="border-t border-slate-100 pt-3 text-xs">
              <strong>Warranties:</strong>{' '}
              {order.warranties
                .map(
                  (w) =>
                    `${w.coverageType} (Valid until ${new Date(
                      w.expiryDate,
                    ).toLocaleDateString()})`,
                )
                .join(', ')}
            </div>
          ) : null}
        </div>
      )}
    </PortalShell>
  );
}

export default function PortalOrderDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <OrderDetailContent />
    </Suspense>
  );
}
