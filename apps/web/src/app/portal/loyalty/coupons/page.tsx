'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface CouponRow {
  id: string;
  code: string;
  description: string | null;
  discountType: string;
  discountValue: string;
  minPurchaseAmount: string;
  expiresAt: string | null;
}

export default function PortalLoyaltyCouponsPage() {
  const [items, setItems] = useState<CouponRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<CouponRow[]>('/portal/loyalty/coupons')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load coupons');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell title="Available Coupons">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {items.map((c) => (
          <div
            key={c.id}
            className="rounded-lg border border-slate-200 bg-white p-4"
          >
            <div className="font-mono text-sm font-bold text-sky-700">
              {c.code}
            </div>
            <div className="mt-1 text-xs text-slate-600">{c.description}</div>
            <div className="mt-2 text-xs text-slate-500">
              Min spend: ₹{c.minPurchaseAmount}
              {c.expiresAt
                ? ` · Expires ${new Date(c.expiresAt).toLocaleDateString()}`
                : ''}
            </div>
          </div>
        ))}
      </div>
    </PortalShell>
  );
}
