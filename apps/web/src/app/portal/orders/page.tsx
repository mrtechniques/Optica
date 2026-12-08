'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface OrderRow {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  orderDate: string;
  branch: { name: string };
  portalStage: { step: number; label: string };
}

export default function PortalOrdersPage() {
  const [items, setItems] = useState<OrderRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<OrderRow[]>('/portal/orders')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load orders');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell
      title="Spectacle Orders"
      subtitle="Track your eyewear fitting, laboratory processing, and collection readiness"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No spectacle orders found.
          </div>
        ) : (
          items.map((o) => (
            <Link
              key={o.id}
              href={`/portal/orders/${o.id}`}
              className="flex flex-wrap items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {o.orderNumber}
                </div>
                <div className="text-xs text-slate-500">
                  {o.branch.name} · {o.orderType}
                </div>
              </div>
              <div className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                {o.portalStage.label}
              </div>
            </Link>
          ))
        )}
      </div>
    </PortalShell>
  );
}
