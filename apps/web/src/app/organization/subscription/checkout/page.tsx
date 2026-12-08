'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface PreviewResponse {
  currentPlan: { id: string; name: string; billingCycle: string };
  targetPlan: { id: string; name: string; billingCycle: string };
  proration: {
    unusedCredit: string;
    newCharge: string;
    netTaxableAmount: string;
  };
  tax: {
    taxableAmount: string;
    cgstAmount: string;
    sgstAmount: string;
    igstAmount: string;
    totalTaxAmount: string;
    totalAmount: string;
    isInterState: boolean;
  };
  limitWarnings: string[];
}

function CheckoutContent() {
  const searchParams = useSearchParams();
  const planId = searchParams.get('planId') ?? '';
  const cycle = (searchParams.get('cycle') as 'MONTHLY' | 'ANNUAL') || 'MONTHLY';

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [orderInfo, setOrderInfo] = useState<{
    providerOrderId: string;
    gateway: string;
    isSandbox: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!planId) return;
    let active = true;
    apiRequest<PreviewResponse>('/subscriptions/preview-change', {
      method: 'POST',
      body: { targetPlanId: planId, targetBillingCycle: cycle },
    })
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Preview failed');
      });
    return () => {
      active = false;
    };
  }, [planId, cycle]);

  async function createOrder() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        payment: { providerOrderId: string; gateway: string; isSandbox: boolean };
      }>('/subscriptions/checkout', {
        method: 'POST',
        body: { planId, billingCycle: cycle },
      });
      setOrderInfo(res.payment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order creation failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell title="Subscription Checkout">
      <div className="mx-auto max-w-2xl space-y-6 p-6">
        <h1 className="text-xl font-bold text-slate-900">
          Subscription Checkout & Tax Summary
        </h1>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {!planId ? (
          <div className="text-sm text-slate-500">
            Select a plan from Compare Plans to begin checkout.
          </div>
        ) : !preview ? (
          <div className="text-sm text-slate-500">Calculating proration & GST...</div>
        ) : (
          <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 text-sm">
            <div className="font-semibold">
              {preview.currentPlan.name} → {preview.targetPlan.name} (
              {preview.targetPlan.billingCycle})
            </div>

            {preview.limitWarnings.map((w) => (
              <div
                key={w}
                className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900"
              >
                {w}
              </div>
            ))}

            <div className="space-y-1 border-t border-slate-100 pt-3 text-xs">
              <div className="flex justify-between">
                <span>Plan Charge</span>
                <span>₹{preview.proration.newCharge}</span>
              </div>
              <div className="flex justify-between">
                <span>Proration Credit</span>
                <span>-₹{preview.proration.unusedCredit}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxable Value</span>
                <span>₹{preview.tax.taxableAmount}</span>
              </div>
              <div className="flex justify-between">
                <span>
                  {preview.tax.isInterState ? 'IGST' : 'CGST + SGST'}
                </span>
                <span>₹{preview.tax.totalTaxAmount}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold">
                <span>Total Payable</span>
                <span>₹{preview.tax.totalAmount}</span>
              </div>
            </div>

            {orderInfo ? (
              <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  Gateway Order Created: <strong>{orderInfo.providerOrderId}</strong>{' '}
                  ({orderInfo.gateway}
                  {orderInfo.isSandbox ? ' SANDBOX' : ''})
                </div>
                <div className="mt-1 text-slate-500">
                  Subscription activates automatically once the backend receives and
                  verifies the payment signature or provider webhook.
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={createOrder}
                className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
              >
                {busy ? 'Creating Order...' : 'Proceed to Payment Order'}
              </button>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function OrganizationSubscriptionCheckoutPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading checkout...</div>}>
      <CheckoutContent />
    </Suspense>
  );
}
