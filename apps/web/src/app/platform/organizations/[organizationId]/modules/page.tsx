'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface OrgModuleRow {
  moduleId: string;
  moduleKey: string;
  name: string;
  category: string;
  description: string | null;
  isCore: boolean;
  isActiveGlobally: boolean;
  isEnabled: boolean;
  entitlementStatus: string;
}

function OrgModulesContent() {
  const params = useParams<{ organizationId: string }>();
  const organizationId = params.organizationId;

  const [orgName, setOrgName] = useState('');
  const [modules, setModules] = useState<OrgModuleRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await platformApiRequest<{
      organization: { id: string; name: string };
      modules: OrgModuleRow[];
    }>(`/platform/organizations/${organizationId}/modules`);
    setOrgName(res.organization.name);
    setModules(res.modules);
  }, [organizationId]);

  useEffect(() => {
    let active = true;
    platformApiRequest<{
      organization: { id: string; name: string };
      modules: OrgModuleRow[];
    }>(`/platform/organizations/${organizationId}/modules`)
      .then((res) => {
        if (!active) return;
        setOrgName(res.organization.name);
        setModules(res.modules);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load modules');
      });
    return () => {
      active = false;
    };
  }, [organizationId]);

  async function toggleModule(mod: OrgModuleRow) {
    setBusyKey(mod.moduleKey);
    setError(null);
    try {
      const action = mod.isEnabled ? 'revoke' : 'grant';
      await platformApiRequest(
        `/platform/organizations/${organizationId}/modules/${action}`,
        {
          method: 'POST',
          body: { moduleKey: mod.moduleKey },
        },
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update entitlement');
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <PlatformShell
      title={`Module Entitlements · ${orgName || 'Tenant'}`}
      subtitle="Grant or revoke hybrid module access without deleting tenant data"
      actions={
        <Link
          href={`/platform/organizations/${organizationId}`}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to Organization
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {modules.map((mod) => (
          <div
            key={mod.moduleKey}
            className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">{mod.name}</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  {mod.category}
                </span>
                {mod.isCore ? (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    CORE
                  </span>
                ) : null}
              </div>
              <div className="mt-1 font-mono text-xs text-slate-500">
                {mod.moduleKey}
              </div>
              {mod.description ? (
                <p className="mt-1 text-xs text-slate-600">{mod.description}</p>
              ) : null}
            </div>

            <button
              type="button"
              disabled={busyKey === mod.moduleKey || (mod.isCore && mod.isEnabled)}
              onClick={() => toggleModule(mod)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold ${
                mod.isEnabled
                  ? 'border border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              } disabled:opacity-50`}
            >
              {mod.isEnabled ? 'Revoke' : 'Grant'}
            </button>
          </div>
        ))}
      </div>
    </PlatformShell>
  );
}

export default function PlatformOrganizationModulesPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading entitlements...</div>}>
      <OrgModulesContent />
    </Suspense>
  );
}
