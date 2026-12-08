'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface CouponRow {
  id: string;
  code: string;
  discountType: string;
  discountValue: string;
  usedCount: number;
  isActive: boolean;
}

export default function OrganizationMarketingCouponsPage() {
  const [items, setItems] = useState<CouponRow[]>([]);
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('10');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<CouponRow[]>('/marketing/coupons')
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

  async function createCoupon(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/marketing/coupons', {
        method: 'POST',
        body: {
          code,
          discountType,
          discountValue: Number(discountValue),
        },
      });
      setCode('');
      const updated = await apiRequest<CouponRow[]>('/marketing/coupons');
      setItems(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create coupon');
    }
  }

  return (
    <WorkspaceShell title="Coupons & Promotional Codes">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={createCoupon}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Code (e.g. EYE10)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="PERCENTAGE">PERCENTAGE</option>
            <option value="FIXED_AMOUNT">FIXED_AMOUNT</option>
            <option value="FRAME_DISCOUNT">FRAME_DISCOUNT</option>
            <option value="LENS_DISCOUNT">LENS_DISCOUNT</option>
          </select>
          <input
            type="number"
            required
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Create Coupon
          </button>
        </form>

        <div className="grid gap-3 md:grid-cols-3">
          {items.map((c) => (
            <div
              key={c.id}
              className="rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="font-mono font-bold">{c.code}</div>
              <div className="mt-1 text-xs text-slate-600">
                {c.discountType} · {c.discountValue} · {c.usedCount} used
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
