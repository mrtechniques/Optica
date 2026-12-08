'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface PlanItem {
  id: string;
  code: string;
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  currencyCode: string;
  maxBranches: number | null;
  maxUsers: number | null;
  trialDays: number;
  isActive: boolean;
  _count?: { subscriptions: number; versions: number };
}

export default function PlatformSubscriptionPlansPage() {
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    platformApiRequest<PlanItem[]>('/platform/subscriptions/plans')
      .then((res) => {
        if (active) setPlans(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load plans');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PlatformShell
      title="Subscription Plans"
      subtitle="Manage commercial tiers, limits, included modules, and immutable versions"
      actions={
        <Link
          href="/platform/subscriptions/plans/new"
          className="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-semibold text-slate-950"
        >
          + Create Plan
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5"
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">{plan.name}</h2>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs">
                  {plan.code}
                </span>
              </div>
              <div className="mt-2 text-sm text-slate-700">
                ₹{plan.monthlyPrice}/mo · ₹{plan.annualPrice}/yr ({plan.currencyCode})
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Branches: {plan.maxBranches ?? 'Unlimited'} · Users:{' '}
                {plan.maxUsers ?? 'Unlimited'} · Trial: {plan.trialDays}d
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-500">
                {plan._count?.subscriptions ?? 0} orgs ·{' '}
                {plan._count?.versions ?? 1} versions
              </span>
              <Link
                href={`/platform/subscriptions/plans/${plan.id}`}
                className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
              >
                Edit & Versions
              </Link>
            </div>
          </div>
        ))}
      </div>
    </PlatformShell>
  );
}
