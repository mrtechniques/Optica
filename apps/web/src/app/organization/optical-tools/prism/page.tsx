'use client';

import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function PrismCalculatorPage() {
  const [eye, setEye] = useState<'OD' | 'OS'>('OD');
  const [lensPower, setLensPower] = useState('+4.00');
  const [hDec, setHDec] = useState('5');
  const [vDec, setVDec] = useState('0');
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest('/optical-tools/prism', {
        method: 'POST',
        body: {
          eye,
          lensPower: Number(lensPower),
          horizontalDecentrationMm: Number(hDec),
          verticalDecentrationMm: Number(vDec),
        },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calculation failed');
    }
  }

  return (
    <WorkspaceShell title="Prism Calculator (Prentice's Rule)">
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
          <select
            value={eye}
            onChange={(e) => setEye(e.target.value as 'OD' | 'OS')}
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="OD">OD (Right Eye)</option>
            <option value="OS">OS (Left Eye)</option>
          </select>
          <input
            type="number"
            step="0.25"
            value={lensPower}
            onChange={(e) => setLensPower(e.target.value)}
            placeholder="Lens Power (D)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.5"
            value={hDec}
            onChange={(e) => setHDec(e.target.value)}
            placeholder="Horiz. Decentration (mm)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.5"
            value={vDec}
            onChange={(e) => setVDec(e.target.value)}
            placeholder="Vert. Decentration (mm)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
          >
            Calculate Prism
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
