'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface RewardRow {
  id: string;
  name: string;
  pointsRequired: number;
  redeemedCount: number;
  isActive: boolean;
}

export default function OrganizationMarketingRewardsPage() {
  const [items, setItems] = useState<RewardRow[]>([]);
  const [name, setName] = useState('');
  const [pointsRequired, setPointsRequired] = useState('200');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<RewardRow[]>('/marketing/rewards')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load rewards');
      });
    return () => {
      active = false;
    };
  }, []);

  async function createReward(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/marketing/rewards', {
        method: 'POST',
        body: { name, pointsRequired: Number(pointsRequired) },
      });
      setName('');
      const updated = await apiRequest<RewardRow[]>('/marketing/rewards');
      setItems(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create reward');
    }
  }

  return (
    <WorkspaceShell title="Reward Catalogue">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={createReward}
          className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-white p-4"
        >
          <input
            required
            placeholder="Reward Name (e.g. Lens Cleaning Kit)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            required
            placeholder="Points Required"
            value={pointsRequired}
            onChange={(e) => setPointsRequired(e.target.value)}
            className="w-36 rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Add Reward
          </button>
        </form>

        <div className="grid gap-3 md:grid-cols-3">
          {items.map((r) => (
            <div
              key={r.id}
              className="rounded-lg border border-slate-200 bg-white p-4"
            >
              <div className="font-semibold">{r.name}</div>
              <div className="mt-1 text-xs text-slate-600">
                {r.pointsRequired} pts · {r.redeemedCount} claimed
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
