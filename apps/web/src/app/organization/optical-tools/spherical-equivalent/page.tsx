'use client';

import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function SphericalEquivalentPage() {
  const [sphere, setSphere] = useState('-2.00');
  const [cylinder, setCylinder] = useState('-1.00');
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest(
        '/optical-tools/prescription/spherical-equivalent',
        {
          method: 'POST',
          body: { od: { sphere: Number(sphere), cylinder: Number(cylinder) } },
        },
      );
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calculation failed');
    }
  }

  return (
    <WorkspaceShell title="Spherical Equivalent Calculator">
      <div className="max-w-lg space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={calculate}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2"
        >
          <input
            type="number"
            step="0.25"
            value={sphere}
            onChange={(e) => setSphere(e.target.value)}
            placeholder="Sphere (D)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.25"
            value={cylinder}
            onChange={(e) => setCylinder(e.target.value)}
            placeholder="Cylinder (D)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
          >
            Calculate SE
          </button>
        </form>
        {result ? (
          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 text-xs">
            {JSON.stringify(result, null, 2)}
          </pre>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
