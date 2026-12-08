'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface SegmentRow {
  id: string;
  name: string;
  description: string | null;
}

export default function OrganizationMarketingSegmentsPage() {
  const [items, setItems] = useState<SegmentRow[]>([]);
  const [name, setName] = useState('');
  const [minPointsBalance, setMinPointsBalance] = useState('100');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<SegmentRow[]>('/marketing/segments')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load segments');
      });
    return () => {
      active = false;
    };
  }, []);

  async function createSegment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/marketing/segments', {
        method: 'POST',
        body: {
          name,
          filterRules: { minPointsBalance: Number(minPointsBalance) },
        },
      });
      setName('');
      const updated = await apiRequest<SegmentRow[]>('/marketing/segments');
      setItems(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create segment');
    }
  }

  return (
    <WorkspaceShell title="Customer Segments">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={createSegment}
          className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-white p-4"
        >
          <input
            required
            placeholder="Segment Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            placeholder="Min Points Balance"
            value={minPointsBalance}
            onChange={(e) => setMinPointsBalance(e.target.value)}
            className="w-40 rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Save Segment
          </button>
        </form>

        <div className="space-y-2">
          {items.map((s) => (
            <div
              key={s.id}
              className="rounded-lg border border-slate-200 bg-white p-4 text-sm font-medium"
            >
              {s.name}
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
