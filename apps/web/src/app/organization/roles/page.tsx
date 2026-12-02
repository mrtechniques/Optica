'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Copy,
  Loader2,
  Plus,
  Power,
  Shield,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { rbacApi, RoleListItem } from '@/lib/rbac-api';

export default function OrganizationRolesPage() {
  const queryClient = useQueryClient();
  const [dupRole, setDupRole] = useState<RoleListItem | null>(null);
  const [dupCode, setDupCode] = useState('');
  const [dupName, setDupName] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const rolesQuery = useQuery({
    queryKey: ['organization-roles'],
    queryFn: rbacApi.listRoles,
  });

  const duplicateMutation = useMutation({
    mutationFn: ({
      roleId,
      code,
      name,
    }: {
      roleId: string;
      code: string;
      name: string;
    }) => rbacApi.duplicateRole(roleId, { code, name }),
    onSuccess: async () => {
      setDupRole(null);
      setDupCode('');
      setDupName('');
      setErrorMsg(null);
      setFeedback('Role duplicated successfully.');
      await queryClient.invalidateQueries({ queryKey: ['organization-roles'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to duplicate role.',
      );
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ roleId, isActive }: { roleId: string; isActive: boolean }) =>
      rbacApi.updateRoleStatus(roleId, isActive),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Role status updated.');
      await queryClient.invalidateQueries({ queryKey: ['organization-roles'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update role status.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (roleId: string) => rbacApi.deleteRole(roleId),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Custom role deleted.');
      await queryClient.invalidateQueries({ queryKey: ['organization-roles'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to delete role.',
      );
    },
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canCreate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ROLES_CREATE);
  const canUpdate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ROLES_UPDATE);
  const canDelete =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ROLES_DELETE);

  const roles = rolesQuery.data ?? [];

  return (
    <WorkspaceShell
      title="Roles & Responsibilities"
      subtitle="Configure organization-wide and branch-specific roles with granular permissions"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Roles' },
      ]}
      actions={
        canCreate ? (
          <Link
            href="/organization/roles/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create custom role</span>
          </Link>
        ) : null
      }
    >
      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {rolesQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {roles.map((role) => (
            <div
              key={role.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0f2942]/10 text-[#0f2942]">
                      <Shield className="h-4 w-4" />
                    </div>
                    <div>
                      <Link
                        href={`/organization/roles/${role.id}`}
                        className="text-sm font-semibold text-slate-900 hover:text-[#0f2942] hover:underline"
                      >
                        {role.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        {role.code} · {role.scope}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {role.isSystem ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                        System
                      </span>
                    ) : (
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                        Custom
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                        role.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {role.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>

                {role.description ? (
                  <p className="text-xs text-slate-600">{role.description}</p>
                ) : null}

                <div className="flex items-center gap-4 text-xs text-slate-500 pt-1">
                  <span>{role.permissionCount} permissions</span>
                  <span>{role.assignedCount} assignments</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <div className="flex items-center gap-2">
                  <Link
                    href={`/organization/roles/${role.id}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <span>View</span>
                    <ArrowRight className="h-3 w-3" />
                  </Link>

                  {canCreate ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDupRole(role);
                        setDupCode(`${role.code}_COPY`);
                        setDupName(`${role.name} Copy`);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3 w-3" />
                      <span>Duplicate</span>
                    </button>
                  ) : null}
                </div>

                {!role.isSystem ? (
                  <div className="flex items-center gap-2">
                    {canUpdate ? (
                      <button
                        type="button"
                        onClick={() =>
                          statusMutation.mutate({
                            roleId: role.id,
                            isActive: !role.isActive,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Power className="h-3 w-3" />
                        <span>{role.isActive ? 'Deactivate' : 'Activate'}</span>
                      </button>
                    ) : null}
                    {canDelete && role.assignedCount === 0 ? (
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(role.id)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {dupRole ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Duplicate role &ldquo;{dupRole.name}&rdquo;
            </h2>
            <TextInput
              label="New role code"
              value={dupCode}
              onChange={(e) => setDupCode(e.target.value.toUpperCase())}
            />
            <TextInput
              label="New role name"
              value={dupName}
              onChange={(e) => setDupName(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDupRole(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  duplicateMutation.isPending ||
                  dupCode.trim().length < 2 ||
                  dupName.trim().length < 2
                }
                onClick={() =>
                  duplicateMutation.mutate({
                    roleId: dupRole.id,
                    code: dupCode,
                    name: dupName,
                  })
                }
                className="rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
              >
                Duplicate role
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
