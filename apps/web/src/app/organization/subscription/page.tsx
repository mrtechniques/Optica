'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface MySubscriptionResponse {
  subscription: {
    id: string;
    status: string;
    billingCycle: string;
    autoRenew: boolean;
    cancelAtPeriodEnd: boolean;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    plan: {
      id: string;
      code: string;
      name: string;
      monthlyPrice: string;
      annualPrice: string;
    };
  };
  trialDaysRemaining: number;
  usage: {
    limits: { maxBranches: number | null; maxUsers: number | null };
    usage: {
      activeBranchesCount: number;
      activeUsersCount: number;
      monthlyInvoicesCount: number;
    };
  };
}

export default function OrganizationSubscriptionPage() {
  const [data, setData] = useState<MySubscriptionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<MySubscriptionResponse>('/subscriptions/me')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load subscription',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Subscription & Billing">
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Subscription & Billing
            </h1>
            <p className="text-sm text-slate-500">
              Manage your OPTICA plan, usage limits, invoices, and renewal settings
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/organization/subscription/plans"
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Compare Plans
            </Link>
            <Link
              href="/organization/subscription/invoices"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
            >
              Invoices
            </Link>
            <Link
              href="/organization/subscription/payments"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
            >
              Payments
            </Link>
            <Link
              href="/organization/subscription/history"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
            >
              History
            </Link>
            <Link
              href="/organization/subscription/settings"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
            >
              Billing Settings
            </Link>
          </div>
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {!data ? (
          <div className="text-sm text-slate-500">Loading subscription...</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Current Plan</div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {data.subscription.plan.name}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Status: <strong>{data.subscription.status}</strong> ·{' '}
                {data.subscription.billingCycle}
              </div>
              {data.subscription.status === 'TRIAL' ? (
                <div className="mt-2 text-xs font-medium text-amber-700">
                  Trial ends in {data.trialDaysRemaining} day(s)
                </div>
              ) : null}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Branch & User Usage</div>
              <div className="mt-1 text-sm font-semibold">
                Branches: {data.usage.usage.activeBranchesCount} /{' '}
                {data.usage.limits.maxBranches ?? 'Unlimited'}
              </div>
              <div className="mt-1 text-sm font-semibold">
                Users: {data.usage.usage.activeUsersCount} /{' '}
                {data.usage.limits.maxUsers ?? 'Unlimited'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Renewal Status</div>
              <div className="mt-1 text-sm font-semibold">
                Auto-Renew: {data.subscription.autoRenew ? 'Enabled' : 'Disabled'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.subscription.currentPeriodEnd
                  ? `Period ends ${new Date(
                      data.subscription.currentPeriodEnd,
                    ).toLocaleDateString()}`
                  : 'No active billing period end date'}
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
