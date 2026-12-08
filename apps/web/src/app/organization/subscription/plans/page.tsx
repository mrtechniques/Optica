'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface PlanOption {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthlyPrice: string;
  annualPrice: string;
  maxBranches: number | null;
  maxUsers: number | null;
  includedModules: string[];
}

export default function OrganizationSubscriptionPlansPage() {
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [cycle, setCycle] = useState<'MONTHLY' | 'ANNUAL'>('MONTHLY');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<PlanOption[]>('/subscriptions/plans')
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
    <WorkspaceShell title="Compare Plans">
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Compare OPTICA Plans
            </h1>
            <p className="text-sm text-slate-500">
              Switch between monthly and annual billing before confirming
            </p>
          </div>
          <div className="flex rounded-md border border-slate-300 bg-white p-1 text-xs">
            <button
              type="button"
              onClick={() => setCycle('MONTHLY')}
              className={`rounded px-3 py-1 font-medium ${
                cycle === 'MONTHLY' ? 'bg-slate-900 text-white' : ''
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle('ANNUAL')}
              className={`rounded px-3 py-1 font-medium ${
                cycle === 'ANNUAL' ? 'bg-slate-900 text-white' : ''
              }`}
            >
              Annual
            </button>
          </div>
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((p) => (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">{p.name}</h2>
                <div className="mt-2 text-2xl font-bold text-slate-900">
                  ₹{cycle === 'ANNUAL' ? p.annualPrice : p.monthlyPrice}
                  <span className="text-xs font-normal text-slate-500">
                    /{cycle === 'ANNUAL' ? 'yr' : 'mo'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-600">{p.description}</p>
                <div className="mt-3 text-xs text-slate-500">
                  Branches: {p.maxBranches ?? 'Unlimited'} · Users:{' '}
                  {p.maxUsers ?? 'Unlimited'}
                </div>
              </div>

              <Link
                href={`/organization/subscription/checkout?planId=${p.id}&cycle=${cycle}`}
                className="mt-4 block rounded-md bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-white"
              >
                Select Plan
              </Link>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
