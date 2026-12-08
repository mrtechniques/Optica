'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function OrganizationSubscriptionSettingsPage() {
  const [billingName, setBillingName] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [billingStateCode, setBillingStateCode] = useState('27');
  const [billingGstin, setBillingGstin] = useState('');
  const [autoRenew, setAutoRenew] = useState(true);
  const [cancelReason, setCancelReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{
      subscription: {
        billingName: string | null;
        billingEmail: string | null;
        billingAddress: string | null;
        billingStateCode: string | null;
        billingGstin: string | null;
        autoRenew: boolean;
      };
    }>('/subscriptions/me')
      .then((res) => {
        if (!active) return;
        setBillingName(res.subscription.billingName ?? '');
        setBillingEmail(res.subscription.billingEmail ?? '');
        setBillingAddress(res.subscription.billingAddress ?? '');
        setBillingStateCode(res.subscription.billingStateCode ?? '27');
        setBillingGstin(res.subscription.billingGstin ?? '');
        setAutoRenew(res.subscription.autoRenew);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load settings');
      });
    return () => {
      active = false;
    };
  }, []);

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/subscriptions/billing-details', {
        method: 'PATCH',
        body: {
          billingName,
          billingEmail,
          billingAddress,
          billingStateCode,
          billingGstin,
          autoRenew,
        },
      });
      setMessage('Billing details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  async function cancelAtPeriodEnd() {
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/subscriptions/cancel', {
        method: 'POST',
        body: {
          immediate: false,
          reason: cancelReason.trim() || 'Requested cancellation at period end',
        },
      });
      setMessage('Subscription scheduled for cancellation at period end.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
    }
  }

  return (
    <WorkspaceShell title="Billing Details & Cancellation">
      <div className="max-w-2xl space-y-6 p-6">
        <h1 className="text-xl font-bold text-slate-900">
          Billing Details & Cancellation
        </h1>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}
        {message ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {message}
          </div>
        ) : null}

        <form
          onSubmit={saveDetails}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2"
        >
          <input
            placeholder="Billing Legal Name"
            value={billingName}
            onChange={(e) => setBillingName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="email"
            placeholder="Billing Email"
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="GSTIN (optional)"
            value={billingGstin}
            onChange={(e) => setBillingGstin(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="State Code (e.g. 27)"
            value={billingStateCode}
            onChange={(e) => setBillingStateCode(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Billing Address"
            value={billingAddress}
            onChange={(e) => setBillingAddress(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={autoRenew}
              onChange={(e) => setAutoRenew(e.target.checked)}
            />
            <span>Enable Auto-Renewal</span>
          </label>
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
          >
            Save Billing Details
          </button>
        </form>

        <div className="rounded-lg border border-red-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-red-700">
            Cancel Subscription
          </h2>
          <div className="mt-2 flex gap-2">
            <input
              placeholder="Cancellation reason..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={cancelAtPeriodEnd}
              className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Cancel at Period End
            </button>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
