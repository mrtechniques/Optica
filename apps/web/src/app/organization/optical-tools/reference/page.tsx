'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface OpticalReferenceEntry {
  id: string;
  key: string;
  category: string;
  title: string;
  summary: string;
  formulaText?: string | null;
}

export default function OpticalReferencePage() {
  const [entries, setEntries] = useState<OpticalReferenceEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ entries?: OpticalReferenceEntry[]; items?: OpticalReferenceEntry[] } | OpticalReferenceEntry[]>(
      '/optical-tools/reference',
    )
      .then((res) => {
        if (!active) return;
        const rows = Array.isArray(res) ? res : (res.entries ?? res.items ?? []);
        setEntries(rows);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load optical reference library');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Optical Reference Library">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          {entries.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-5 text-xs text-slate-500">
              No reference entries available.
            </div>
          ) : (
            entries.map((entry) => (
              <div key={entry.id} className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {entry.category}
                </div>
                <h2 className="mt-1 text-base font-semibold text-slate-900">{entry.title}</h2>
                <p className="mt-2 text-sm text-slate-600">{entry.summary}</p>
                {entry.formulaText ? (
                  <pre className="mt-3 overflow-x-auto rounded bg-slate-50 p-2 text-xs text-slate-800">
                    {entry.formulaText}
                  </pre>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}
