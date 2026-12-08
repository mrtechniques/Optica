'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface RewardRow {
  id: string;
  name: string;
  description: string | null;
  pointsRequired: number;
  isActive: boolean;
}

export default function PortalLoyaltyRewardsPage() {
  const [items, setItems] = useState<RewardRow[]>([]);
  const [claimCode, setClaimCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<RewardRow[]>('/portal/loyalty/rewards')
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

  async function redeem(rewardId: string) {
    setError(null);
    setClaimCode(null);
    try {
      const res = await portalApiRequest<{
        redemption: { redemptionCode: string };
      }>(`/portal/loyalty/rewards/${rewardId}/redeem`, { method: 'POST' });
      setClaimCode(res.redemption.redemptionCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Redemption failed');
    }
  }

  return (
    <PortalShell title="Reward Catalogue">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {claimCode ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          Reward claimed! Present code at the optical store:{' '}
          <strong className="font-mono">{claimCode}</strong>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((r) => (
          <div
            key={r.id}
            className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4"
          >
            <div>
              <div className="font-semibold text-slate-900">{r.name}</div>
              <p className="mt-1 text-xs text-slate-600">{r.description}</p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
              <span className="text-xs font-bold text-sky-700">
                {r.pointsRequired} pts
              </span>
              <button
                type="button"
                disabled={!r.isActive}
                onClick={() => redeem(r.id)}
                className="rounded bg-sky-600 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Redeem
              </button>
            </div>
          </div>
        ))}
      </div>
    </PortalShell>
  );
}
