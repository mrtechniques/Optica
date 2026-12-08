'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface CalculationRecordRow {
  id: string;
  calculationType: string;
  formulaVersion?: string | null;
  createdAt: string;
  inputSnapshot: Record<string, unknown>;
  outputSnapshot: Record<string, unknown>;
}

export default function OpticalHistoryPage() {
  const [records, setRecords] = useState<CalculationRecordRow[]>([]);
  const [reportHtml, setReportHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ items?: CalculationRecordRow[] } | CalculationRecordRow[]>('/optical-tools/history')
      .then((res) => {
        if (!active) return;
        const rows = Array.isArray(res) ? res : (res.items ?? []);
        setRecords(rows);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load calculation history');
      });
    return () => {
      active = false;
    };
  }, []);

  async function viewReport(id: string) {
    setError(null);
    try {
      const res = await apiRequest<{ html?: string } | string>(`/optical-tools/history/${id}/report`);
      setReportHtml(typeof res === 'string' ? res : (res.html ?? JSON.stringify(res, null, 2)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load printable report');
    }
  }

  return (
    <WorkspaceShell title="Optical Calculation History">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Formula</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-xs text-slate-500">
                    No saved optical calculations yet.
                  </td>
                </tr>
              ) : (
                records.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{row.calculationType}</td>
                    <td className="px-4 py-3 text-slate-600">{row.formulaVersion ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => viewReport(row.id)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Printable Report
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {reportHtml ? (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase text-slate-600">Report Preview</span>
              <button
                type="button"
                onClick={() => setReportHtml(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <iframe
              title="Optical Calculation Report"
              srcDoc={reportHtml}
              className="h-96 w-full rounded border border-slate-200"
            />
          </div>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
