'use client';

import { useQuery } from '@tanstack/react-query';
import { KeyRound, Loader2, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { rbacApi } from '@/lib/rbac-api';

export default function PermissionCataloguePage() {
  const [search, setSearch] = useState('');

  const catalogueQuery = useQuery({
    queryKey: ['permission-catalogue'],
    queryFn: rbacApi.getPermissionCatalogue,
  });

  const filteredModules = useMemo(() => {
    const modules = catalogueQuery.data?.modules ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return modules;
    return modules
      .map((m) => ({
        ...m,
        permissions: m.permissions.filter(
          (p) =>
            p.key.toLowerCase().includes(q) ||
            p.label.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            m.moduleLabel.toLowerCase().includes(q),
        ),
      }))
      .filter((m) => m.permissions.length > 0);
  }, [catalogueQuery.data, search]);

  return (
    <WorkspaceShell
      title="Permission Catalogue"
      subtitle="Centrally defined OPTICA permissions organized by module, resource, action, and scope"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Permissions' },
      ]}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <KeyRound className="h-4 w-4 text-[#0f2942]" />
          <span>
            {catalogueQuery.data?.totalPermissions ?? 0} total permissions across{' '}
            {catalogueQuery.data?.modules.length ?? 0} modules
          </span>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by key, module, or action..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#0f2942] focus:outline-none"
          />
        </div>
      </div>

      {catalogueQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : catalogueQuery.error ? (
        <FormAlert
          variant="error"
          message={
            catalogueQuery.error instanceof ApiClientError
              ? catalogueQuery.error.message
              : 'Unable to load permission catalogue.'
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredModules.map((mod) => (
            <section
              key={mod.moduleKey}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  {mod.moduleLabel}
                </h2>
                <span className="text-xs text-slate-500">
                  {mod.permissions.length} permissions
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                  <thead className="bg-white text-slate-500">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Permission Key</th>
                      <th className="px-5 py-2.5 font-medium">Label</th>
                      <th className="px-5 py-2.5 font-medium">Action</th>
                      <th className="px-5 py-2.5 font-medium">Scope</th>
                      <th className="px-5 py-2.5 font-medium">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mod.permissions.map((perm) => (
                      <tr key={perm.key}>
                        <td className="px-5 py-2.5">
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                            {perm.key}
                          </code>
                        </td>
                        <td className="px-5 py-2.5 font-medium text-slate-900">
                          {perm.label}
                        </td>
                        <td className="px-5 py-2.5 capitalize text-slate-600">
                          {perm.action}
                        </td>
                        <td className="px-5 py-2.5 capitalize text-slate-600">
                          {perm.scope}
                        </td>
                        <td className="px-5 py-2.5 text-slate-500">
                          {perm.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </WorkspaceShell>
  );
}
