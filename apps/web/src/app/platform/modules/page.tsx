'use client';

import { useCallback, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface PlatformModuleRow {
  id: string;
  moduleKey: string;
  name: string;
  description: string | null;
  category: string;
  isCore: boolean;
  isActiveGlobally: boolean;
  tenantActivationStats: { enabled: number; disabled: number };
}

export default function PlatformModulesPage() {
  const [modules, setModules] = useState<PlatformModuleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const data = await platformApiRequest<PlatformModuleRow[]>('/platform/modules');
    setModules(data);
  }, []);

  useEffect(() => {
    let active = true;
    platformApiRequest<PlatformModuleRow[]>('/platform/modules')
      .then((data) => {
        if (active) setModules(data);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load modules');
      });
    return () => {
      active = false;
    };
  }, []);

  async function toggleGlobal(mod: PlatformModuleRow) {
    setBusyId(mod.id);
    setError(null);
    try {
      await platformApiRequest(`/platform/modules/${mod.id}`, {
        method: 'PATCH',
        body: { isActiveGlobally: !mod.isActiveGlobally },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update module');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PlatformShell
      title="Platform Module Catalogue"
      subtitle="Global SaaS module definitions and tenant adoption counts"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {modules.map((mod) => (
          <div
            key={mod.id}
            className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{mod.name}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  {mod.category}
                </span>
              </div>
              <div className="mt-1 font-mono text-xs text-slate-500">
                {mod.moduleKey}
              </div>
              {mod.description ? (
                <p className="mt-2 text-xs text-slate-600">{mod.description}</p>
              ) : null}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-500">
                {mod.tenantActivationStats.enabled} orgs enabled
              </span>
              <button
                type="button"
                disabled={busyId === mod.id || mod.isCore}
                onClick={() => toggleGlobal(mod)}
                className={`rounded px-2.5 py-1 font-semibold ${
                  mod.isActiveGlobally
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-200 text-slate-700'
                } disabled:opacity-50`}
              >
                {mod.isCore
                  ? 'Core Active'
                  : mod.isActiveGlobally
                    ? 'Active Globally'
                    : 'Paused'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </PlatformShell>
  );
}
