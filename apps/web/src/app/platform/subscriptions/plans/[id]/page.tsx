'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface PlanDetail {
  id: string;
  code: string;
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  maxBranches: number | null;
  maxUsers: number | null;
  isActive: boolean;
  versions: Array<{
    id: string;
    versionNumber: number;
    monthlyPrice: string;
    annualPrice: string;
    createdAt: string;
  }>;
}

function PlanDetailContent() {
  const params = useParams<{ id: string }>();
  const planId = params.id;
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  const [name, setName] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('');
  const [annualPrice, setAnnualPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    platformApiRequest<PlanDetail>(`/platform/subscriptions/plans/${planId}`)
      .then((res) => {
        if (!active) return;
        setPlan(res);
        setName(res.name);
        setMonthlyPrice(res.monthlyPrice);
        setAnnualPrice(res.annualPrice);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load plan');
      });
    return () => {
      active = false;
    };
  }, [planId]);

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await platformApiRequest(`/platform/subscriptions/plans/${planId}`, {
        method: 'PATCH',
        body: {
          name,
          monthlyPrice: Number(monthlyPrice),
          annualPrice: Number(annualPrice),
        },
      });
      const refreshed = await platformApiRequest<PlanDetail>(
        `/platform/subscriptions/plans/${planId}`,
      );
      setPlan(refreshed);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update plan');
    }
  }

  return (
    <PlatformShell
      title={plan ? `${plan.name} (${plan.code})` : 'Plan Detail'}
      subtitle="Updating pricing creates an immutable SubscriptionPlanVersion snapshot"
      actions={
        <Link
          href="/platform/subscriptions/plans"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        >
          Back
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Plan updated and new version snapshot created.
        </div>
      ) : null}

      {!plan ? (
        <div className="text-sm text-slate-500">Loading plan...</div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <form
            onSubmit={handleUpdate}
            className="space-y-3 rounded-lg border border-slate-200 bg-white p-4"
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              value={monthlyPrice}
              onChange={(e) => setMonthlyPrice(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              value={annualPrice}
              onChange={(e) => setAnnualPrice(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            >
              Save & Snapshot Version
            </button>
          </form>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">
              Pricing Version History
            </h2>
            <div className="space-y-2 text-xs">
              {plan.versions.map((v) => (
                <div
                  key={v.id}
                  className="flex justify-between rounded border border-slate-100 px-3 py-2"
                >
                  <span className="font-mono font-semibold">
                    v{v.versionNumber}
                  </span>
                  <span>
                    ₹{v.monthlyPrice}/mo · ₹{v.annualPrice}/yr
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  );
}

export default function PlatformPlanDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading plan...</div>}>
      <PlanDetailContent />
    </Suspense>
  );
}
