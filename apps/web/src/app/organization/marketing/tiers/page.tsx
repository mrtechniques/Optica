'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface TierRow {
  id: string;
  name: string;
  code: string;
  minLifetimePoints: number;
  earningMultiplier: string;
}

export default function OrganizationLoyaltyTiersPage() {
  const [items, setItems] = useState<TierRow[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [minLifetimePoints, setMinLifetimePoints] = useState('500');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<TierRow[]>('/marketing/tiers')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load tiers');
      });
    return () => {
      active = false;
    };
  }, []);

  async function createTier(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/marketing/tiers', {
        method: 'POST',
        body: {
          name,
          code,
          minLifetimeSpend: 0,
          minLifetimePoints: Number(minLifetimePoints),
        },
      });
      setName('');
      setCode('');
      const updated = await apiRequest<TierRow[]>('/marketing/tiers');
      setItems(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tier');
    }
  }

  return (
    <WorkspaceShell title="Membership Tiers">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={createTier}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Tier Name (e.g. Gold)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Code (e.g. GOLD)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            placeholder="Min Lifetime Pts"
            value={minLifetimePoints}
            onChange={(e) => setMinLifetimePoints(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Add Tier
          </button>
        </form>

        <div className="grid gap-3 md:grid-cols-3">
          {items.map((t) => (
            <div
              key={t.id}
              className="rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="font-bold">{t.name}</div>
              <div className="font-mono text-xs text-slate-500">{t.code}</div>
              <div className="mt-2 text-xs text-slate-600">
                Min {t.minLifetimePoints} pts · {t.earningMultiplier}x multiplier
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
