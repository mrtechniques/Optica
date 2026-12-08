'use client';

import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function PdCalculatorPage() {
  const [aMm, setAMm] = useState('52');
  const [dblMm, setDblMm] = useState('18');
  const [monoPdRightMm, setMonoPdRightMm] = useState('31.5');
  const [monoPdLeftMm, setMonoPdLeftMm] = useState('31.5');
  const [edMm, setEdMm] = useState('56');
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest('/optical-tools/pd', {
        method: 'POST',
        body: {
          aMm: Number(aMm),
          dblMm: Number(dblMm),
          monoPdRightMm: monoPdRightMm ? Number(monoPdRightMm) : undefined,
          monoPdLeftMm: monoPdLeftMm ? Number(monoPdLeftMm) : undefined,
          edMm: edMm ? Number(edMm) : undefined,
        },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calculation failed');
    }
  }

  return (
    <WorkspaceShell title="PD & Decentration Calculator">
      <div className="max-w-xl space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={calculate}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2"
        >
          <label className="text-xs text-slate-600">
            Frame A (mm)
            <input
              type="number"
              step="0.5"
              value={aMm}
              onChange={(e) => setAMm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Frame DBL (mm)
            <input
              type="number"
              step="0.5"
              value={dblMm}
              onChange={(e) => setDblMm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Mono PD Right (mm)
            <input
              type="number"
              step="0.5"
              value={monoPdRightMm}
              onChange={(e) => setMonoPdRightMm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600">
            Mono PD Left (mm)
            <input
              type="number"
              step="0.5"
              value={monoPdLeftMm}
              onChange={(e) => setMonoPdLeftMm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs text-slate-600 sm:col-span-2">
            Effective Diameter ED (mm)
            <input
              type="number"
              step="0.5"
              value={edMm}
              onChange={(e) => setEdMm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
          >
            Calculate PD &amp; Minimum Blank Size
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
