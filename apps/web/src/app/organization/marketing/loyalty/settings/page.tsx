'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function OrganizationLoyaltySettingsPage() {
  const [name, setName] = useState('OPTICA Rewards');
  const [isActive, setIsActive] = useState(true);
  const [spendPerPoint, setSpendPerPoint] = useState('100');
  const [pointsPerUnit, setPointsPerUnit] = useState('1');
  const [pointMonetaryValue, setPointMonetaryValue] = useState('0.10');
  const [minRedemptionPoints, setMinRedemptionPoints] = useState('100');
  const [maxRedemptionPercent, setMaxRedemptionPercent] = useState('20');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{
      name: string;
      isActive: boolean;
      spendPerPoint: string;
      pointsPerUnit: number;
      pointMonetaryValue: string;
      minRedemptionPoints: number;
      maxRedemptionPercent: string;
    } | null>('/marketing/loyalty/program')
      .then((res) => {
        if (!active || !res) return;
        setName(res.name);
        setIsActive(res.isActive);
        setSpendPerPoint(res.spendPerPoint);
        setPointsPerUnit(String(res.pointsPerUnit));
        setPointMonetaryValue(res.pointMonetaryValue);
        setMinRedemptionPoints(String(res.minRedemptionPoints));
        setMaxRedemptionPercent(res.maxRedemptionPercent);
      })
      .catch(() => {
        // no programme yet
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    try {
      await apiRequest('/marketing/loyalty/program', {
        method: 'PUT',
        body: {
          name,
          isActive,
          spendPerPoint: Number(spendPerPoint),
          pointsPerUnit: Number(pointsPerUnit),
          pointMonetaryValue: Number(pointMonetaryValue),
          minRedemptionPoints: Number(minRedemptionPoints),
          maxRedemptionPercent: Number(maxRedemptionPercent),
        },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    }
  }

  return (
    <WorkspaceShell title="Loyalty Programme Settings">
      <div className="max-w-2xl p-6">
        {error ? (
          <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        {saved ? (
          <div className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            Programme saved and new version snapshot recorded.
          </div>
        ) : null}

        <form
          onSubmit={save}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2"
        >
          <input
            required
            placeholder="Programme Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Programme Active</span>
          </label>
          <input
            type="number"
            step="0.01"
            placeholder="Spend per unit (₹)"
            value={spendPerPoint}
            onChange={(e) => setSpendPerPoint(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            placeholder="Points per unit"
            value={pointsPerUnit}
            onChange={(e) => setPointsPerUnit(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.01"
            placeholder="Point monetary value (₹)"
            value={pointMonetaryValue}
            onChange={(e) => setPointMonetaryValue(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            placeholder="Min redemption points"
            value={minRedemptionPoints}
            onChange={(e) => setMinRedemptionPoints(e.target.value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
          >
            Save Programme
          </button>
        </form>
      </div>
    </WorkspaceShell>
  );
}
