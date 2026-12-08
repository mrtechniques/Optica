'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

export default function PlatformCreatePlanPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [monthlyPrice, setMonthlyPrice] = useState('2499');
  const [annualPrice, setAnnualPrice] = useState('24990');
  const [maxBranches, setMaxBranches] = useState('3');
  const [maxUsers, setMaxUsers] = useState('15');
  const [modulesCsv, setModulesCsv] = useState(
    'auth,organizations,branches,customers,catalog,inventory,sales,clinic',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await platformApiRequest('/platform/subscriptions/plans', {
        method: 'POST',
        body: {
          code,
          name,
          monthlyPrice: Number(monthlyPrice),
          annualPrice: Number(annualPrice),
          maxBranches: maxBranches ? Number(maxBranches) : null,
          maxUsers: maxUsers ? Number(maxUsers) : null,
          includedModules: modulesCsv
            .split(',')
            .map((m) => m.trim())
            .filter(Boolean),
        },
      });
      router.push('/platform/subscriptions/plans');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create plan');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PlatformShell
      title="Create Subscription Plan"
      subtitle="Define a new commercial plan with limits and module entitlements"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="grid max-w-2xl gap-4 rounded-lg border border-slate-200 bg-white p-6 sm:grid-cols-2"
      >
        <input
          required
          placeholder="Plan Code (e.g. GROWTH)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          placeholder="Plan Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          type="number"
          placeholder="Monthly Price (INR)"
          value={monthlyPrice}
          onChange={(e) => setMonthlyPrice(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          type="number"
          placeholder="Annual Price (INR)"
          value={annualPrice}
          onChange={(e) => setAnnualPrice(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          placeholder="Max Branches"
          value={maxBranches}
          onChange={(e) => setMaxBranches(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="number"
          placeholder="Max Users"
          value={maxUsers}
          onChange={(e) => setMaxUsers(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={modulesCsv}
          onChange={(e) => setModulesCsv(e.target.value)}
          placeholder="Comma-separated module keys"
          className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
        >
          {saving ? 'Creating...' : 'Create Plan'}
        </button>
      </form>
    </PlatformShell>
  );
}
