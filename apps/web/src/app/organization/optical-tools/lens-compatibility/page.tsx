'use client';

import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function LensCompatibilityPage() {
  const [sphere, setSphere] = useState('-4.50');
  const [cylinder, setCylinder] = useState('-1.25');
  const [addPower, setAddPower] = useState('2.00');
  const [frameA, setFrameA] = useState('52');
  const [frameDbl, setFrameDbl] = useState('18');
  const [monoPdMm, setMonoPdMm] = useState('31.5');
  const [requiresPhotochromic, setRequiresPhotochromic] = useState(false);
  const [requiresPolarized, setRequiresPolarized] = useState(false);
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  async function checkCompatibility(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest('/optical-tools/lens-compatibility/check', {
        method: 'POST',
        body: {
          sphere: Number(sphere),
          cylinder: Number(cylinder),
          addPower: addPower ? Number(addPower) : undefined,
          frameA: frameA ? Number(frameA) : undefined,
          frameDbl: frameDbl ? Number(frameDbl) : undefined,
          monoPdMm: monoPdMm ? Number(monoPdMm) : undefined,
          requiresPhotochromic,
          requiresPolarized,
        },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compatibility check failed');
    }
  }

  return (
    <WorkspaceShell title="Lens Compatibility Assistant">
      <div className="max-w-2xl space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={checkCompatibility}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-3"
        >
          <label className="text-xs text-slate-600">
            Sphere (D)
            <input
              type="number"
              step="0.25"
              value={sphere}
              onChange={(e) => setSphere(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Cylinder (D)
            <input
              type="number"
              step="0.25"
              value={cylinder}
              onChange={(e) => setCylinder(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Add Power (D)
            <input
              type="number"
              step="0.25"
              value={addPower}
              onChange={(e) => setAddPower(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Frame A (mm)
            <input
              type="number"
              step="0.5"
              value={frameA}
              onChange={(e) => setFrameA(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Frame DBL (mm)
            <input
              type="number"
              step="0.5"
              value={frameDbl}
              onChange={(e) => setFrameDbl(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Mono PD (mm)
            <input
              type="number"
              step="0.5"
              value={monoPdMm}
              onChange={(e) => setMonoPdMm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={requiresPhotochromic}
              onChange={(e) => setRequiresPhotochromic(e.target.checked)}
            />
            Photochromic
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={requiresPolarized}
              onChange={(e) => setRequiresPolarized(e.target.checked)}
            />
            Polarized
          </label>
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-3"
          >
            Check Lens Compatibility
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
