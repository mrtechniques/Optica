'use client';

import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function PrescriptionCalculatorPage() {
  const [odSph, setOdSph] = useState('-2.00');
  const [odCyl, setOdCyl] = useState('-1.00');
  const [odAxis, setOdAxis] = useState('180');
  const [odAdd, setOdAdd] = useState('1.50');
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);

  async function calculate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest('/optical-tools/prescription/calculate', {
        method: 'POST',
        body: {
          od: {
            sphere: Number(odSph),
            cylinder: Number(odCyl),
            axis: Number(odAxis),
            addPower: Number(odAdd),
          },
        },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calculation failed');
    }
  }

  return (
    <WorkspaceShell title="Full Prescription Calculator">
      <div className="max-w-2xl space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={calculate}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-4"
        >
          <input
            type="number"
            step="0.25"
            value={odSph}
            onChange={(e) => setOdSph(e.target.value)}
            placeholder="OD Sphere (D)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.25"
            value={odCyl}
            onChange={(e) => setOdCyl(e.target.value)}
            placeholder="OD Cylinder (D)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="1"
            max="180"
            value={odAxis}
            onChange={(e) => setOdAxis(e.target.value)}
            placeholder="Axis (°)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.25"
            value={odAdd}
            onChange={(e) => setOdAdd(e.target.value)}
            placeholder="ADD (D)"
            className="rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-4"
          >
            Calculate SE, Transposition & Near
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
