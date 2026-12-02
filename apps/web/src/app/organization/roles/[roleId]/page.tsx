'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery } from '@tanstack/react-query';
import { Edit3, KeyRound, Loader2, Users } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { rbacApi } from '@/lib/rbac-api';

function RoleDetailContent() {
  const params = useParams<{ roleId: string }>();
  const roleId = params.roleId;

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const roleQuery = useQuery({
    queryKey: ['role-detail', roleId],
    queryFn: () => rbacApi.getRole(roleId),
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canUpdate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ROLES_UPDATE);

  const role = roleQuery.data;

  return (
    <WorkspaceShell
      title={role ? role.name : 'Role Details'}
      subtitle={
        role ? `${role.code} · ${role.scope} scope` : 'Loading role details...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Roles', href: '/organization/roles' },
        { label: role?.code ?? 'Details' },
      ]}
      actions={
        role && canUpdate && role.code !== 'OWNER' ? (
          <Link
            href={`/organization/roles/${role.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit role &amp; permissions</span>
          </Link>
        ) : null
      }
    >
      {roleQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : roleQuery.error || !role ? (
        <FormAlert
          variant="error"
          message={
            roleQuery.error instanceof ApiClientError
              ? roleQuery.error.message
              : 'Role not found.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#0f2942]" />
                <span>Granted Permissions ({role.permissions.length})</span>
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                  role.isActive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                {role.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>

            {role.description ? (
              <p className="text-xs text-slate-600">{role.description}</p>
            ) : null}

            <div className="flex flex-wrap gap-1.5 pt-2">
              {role.permissions.map((perm) => (
                <code
                  key={perm}
                  className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-800"
                >
                  {perm}
                </code>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-[#0f2942]" />
              <span>Assigned Employees ({role.assignments.length})</span>
            </h2>

            {role.assignments.length === 0 ? (
              <p className="text-xs text-slate-500">
                No employees currently assigned to this role.
              </p>
            ) : (
              <div className="space-y-2.5">
                {role.assignments.map((a) => (
                  <Link
                    key={a.userRoleId}
                    href={`/organization/employees/${a.userId}`}
                    className="block rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs hover:border-[#0f2942]"
                  >
                    <p className="font-semibold text-slate-900">
                      {a.firstName} {a.lastName}
                    </p>
                    <p className="text-slate-500">{a.email}</p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {a.branch
                        ? `Branch: ${a.branch.name} (${a.branch.code})`
                        : 'Organization-wide'}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </WorkspaceShell>
  );
}

export default function RoleDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      }
    >
      <RoleDetailContent />
    </Suspense>
  );
}
