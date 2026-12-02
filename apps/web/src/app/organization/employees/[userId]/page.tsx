'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import {
  UpdateUserProfileInput,
  updateUserProfileSchema,
} from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CheckCircle2,
  History,
  KeyRound,
  Loader2,
  Plus,
  Save,
  Shield,
  Trash2,
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { rbacApi } from '@/lib/rbac-api';

function EmployeeProfileContent() {
  const params = useParams<{ userId: string }>();
  const userId = params.userId;
  const queryClient = useQueryClient();

  const [assignRoleId, setAssignRoleId] = useState('');
  const [assignBranchId, setAssignBranchId] = useState('');
  const [effectiveBranchId, setEffectiveBranchId] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [showSuspendModal, setShowSuspendModal] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const userQuery = useQuery({
    queryKey: ['user-detail', userId],
    queryFn: () => rbacApi.getUser(userId),
  });

  const rolesQuery = useQuery({
    queryKey: ['organization-roles'],
    queryFn: rbacApi.listRoles,
  });

  const effectiveQuery = useQuery({
    queryKey: ['user-effective-permissions', userId, effectiveBranchId],
    queryFn: () =>
      rbacApi.getEffectivePermissions(userId, effectiveBranchId || undefined),
    enabled: Boolean(userQuery.data),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(updateUserProfileSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      phone: '',
      defaultBranchId: '',
    },
  });

  useEffect(() => {
    if (!userQuery.data) return;
    reset({
      firstName: userQuery.data.user.firstName,
      lastName: userQuery.data.user.lastName,
      phone: userQuery.data.user.phone ?? '',
      defaultBranchId: userQuery.data.membership.defaultBranchId ?? '',
    });
  }, [userQuery.data, reset]);

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['user-detail', userId] });
    await queryClient.invalidateQueries({
      queryKey: ['user-effective-permissions', userId],
    });
    await queryClient.invalidateQueries({ queryKey: ['organization-users'] });
  };

  const updateMutation = useMutation({
    mutationFn: (values: UpdateUserProfileInput) =>
      rbacApi.updateUser(userId, {
        firstName: values.firstName,
        lastName: values.lastName,
        phone: values.phone ?? null,
        defaultBranchId: values.defaultBranchId ?? null,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Employee details updated.');
      await invalidateAll();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Update failed.',
      );
    },
  });

  const assignRoleMutation = useMutation({
    mutationFn: () =>
      rbacApi.assignUserRoles(userId, [
        {
          roleId: assignRoleId,
          branchId: assignBranchId || null,
        },
      ]),
    onSuccess: async () => {
      setAssignRoleId('');
      setAssignBranchId('');
      setErrorMsg(null);
      setFeedback('Role assigned to employee.');
      await invalidateAll();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Role assignment failed.',
      );
    },
  });

  const removeRoleMutation = useMutation({
    mutationFn: (userRoleId: string) =>
      rbacApi.removeUserRole(userId, userRoleId),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Role assignment removed.');
      await invalidateAll();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to remove role.',
      );
    },
  });

  const suspendMutation = useMutation({
    mutationFn: (reason: string) => rbacApi.suspendUser(userId, reason),
    onSuccess: async () => {
      setShowSuspendModal(false);
      setSuspendReason('');
      setErrorMsg(null);
      setFeedback('Employee suspended and active sessions revoked.');
      await invalidateAll();
    },
    onError: (err) => {
      setShowSuspendModal(false);
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Suspension failed.',
      );
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: () => rbacApi.reactivateUser(userId),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Employee membership reactivated.');
      await invalidateAll();
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Reactivation failed.',
      );
    },
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canEdit =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.USERS_UPDATE);
  const canAssignRoles =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.USERS_ASSIGN_ROLES);
  const canSuspend =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.USERS_SUSPEND);

  const detail = userQuery.data;
  const activeRoles = (rolesQuery.data ?? []).filter((r) => r.isActive);
  const selectedRole = activeRoles.find((r) => r.id === assignRoleId);

  return (
    <WorkspaceShell
      title={
        detail
          ? `${detail.user.firstName} ${detail.user.lastName}`
          : 'Employee Profile'
      }
      subtitle={detail ? detail.user.email : 'Loading employee profile...'}
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Employees', href: '/organization/employees' },
        {
          label: detail
            ? `${detail.user.firstName} ${detail.user.lastName}`
            : 'Profile',
        },
      ]}
      actions={
        detail && !detail.isOwner && canSuspend ? (
          detail.membership.status === 'ACTIVE' ? (
            <button
              type="button"
              onClick={() => setShowSuspendModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-50"
            >
              <Ban className="h-3.5 w-3.5" />
              <span>Suspend employee</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={reactivateMutation.isPending}
              onClick={() => reactivateMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Reactivate employee</span>
            </button>
          )
        ) : null
      }
    >
      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {userQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : userQuery.error || !detail ? (
        <FormAlert
          variant="error"
          message={
            userQuery.error instanceof ApiClientError
              ? userQuery.error.message
              : 'Employee not found.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <form
              onSubmit={handleSubmit((values) => updateMutation.mutate(values))}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Account &amp; Membership Details
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                    detail.membership.status === 'ACTIVE'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {detail.membership.status}
                </span>
              </div>

              {detail.membership.suspensionReason ? (
                <FormAlert
                  variant="error"
                  message={`Suspension reason: ${detail.membership.suspensionReason}`}
                />
              ) : null}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <TextInput
                  label="First name"
                  disabled={!canEdit}
                  error={errors.firstName?.message}
                  {...register('firstName')}
                />
                <TextInput
                  label="Last name"
                  disabled={!canEdit}
                  error={errors.lastName?.message}
                  {...register('lastName')}
                />
                <TextInput
                  label="Phone"
                  disabled={!canEdit}
                  error={errors.phone?.message}
                  {...register('phone')}
                />
                <div className="space-y-1.5">
                  <label
                    htmlFor="empDefaultBranchSelect"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Default branch
                  </label>
                  <select
                    id="empDefaultBranchSelect"
                    disabled={!canEdit}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                    {...register('defaultBranchId')}
                  >
                    <option value="">None</option>
                    {detail.branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {canEdit ? (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={updateMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save details</span>
                  </button>
                </div>
              ) : null}
            </form>

            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#0f2942]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Assigned Roles ({detail.roles.length})
                </h2>
              </div>

              {detail.roles.length === 0 ? (
                <p className="text-xs text-slate-500">No roles assigned yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {detail.roles.map((r) => (
                    <div
                      key={r.userRoleId}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {r.name}{' '}
                          <span className="font-normal text-slate-500">
                            ({r.code})
                          </span>
                        </p>
                        <p className="text-slate-500">
                          {r.branch
                            ? `Branch-scoped: ${r.branch.name} (${r.branch.code})`
                            : 'Organization-wide'}
                          {' · '}
                          {r.permissionCount} permissions
                        </p>
                      </div>
                      {canAssignRoles && !detail.isOwner ? (
                        <button
                          type="button"
                          onClick={() => removeRoleMutation.mutate(r.userRoleId)}
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Remove role"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              {canAssignRoles && !detail.isOwner ? (
                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <p className="text-xs font-medium text-slate-700">
                    Assign additional role
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      aria-label="Role to assign"
                      value={assignRoleId}
                      onChange={(e) => {
                        setAssignRoleId(e.target.value);
                        setAssignBranchId('');
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    >
                      <option value="">Select role</option>
                      {activeRoles
                        .filter((r) => r.code !== 'OWNER')
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.scope})
                          </option>
                        ))}
                    </select>

                    <select
                      aria-label="Target branch for role"
                      value={assignBranchId}
                      disabled={selectedRole?.scope !== 'BRANCH'}
                      onChange={(e) => setAssignBranchId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-50"
                    >
                      <option value="">
                        {selectedRole?.scope === 'BRANCH'
                          ? 'Select assigned branch'
                          : 'Organization-wide'}
                      </option>
                      {detail.branches.map((b) => (
                        <option key={b.branchId} value={b.branchId}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={
                        assignRoleMutation.isPending ||
                        !assignRoleId ||
                        (selectedRole?.scope === 'BRANCH' && !assignBranchId)
                      }
                      onClick={() => assignRoleMutation.mutate()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0f2942] px-3 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Assign role</span>
                    </button>
                  </div>
                </div>
              ) : null}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#0f2942]" />
                  <span>Effective Permissions Viewer</span>
                </h2>
                <select
                  aria-label="Inspect effective permissions for branch"
                  value={effectiveBranchId}
                  onChange={(e) => setEffectiveBranchId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                >
                  <option value="">Organization-wide scope</option>
                  {detail.branches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              {effectiveQuery.data ? (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-600">
                    Active effective permissions:{' '}
                    <span className="font-semibold text-slate-900">
                      {effectiveQuery.data.effectivePermissions.length}
                    </span>
                    {effectiveQuery.data.blockedByInactiveModule.length > 0
                      ? ` (${effectiveQuery.data.blockedByInactiveModule.length} gated by inactive modules)`
                      : ''}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {effectiveQuery.data.effectivePermissions.map((perm) => (
                      <code
                        key={perm}
                        className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-800"
                      >
                        {perm}
                      </code>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <History className="h-4 w-4 text-[#0f2942]" />
              <span>Recent Audit Activity</span>
            </h2>
            {detail.auditHistory.length === 0 ? (
              <p className="text-xs text-slate-500">No recent audit events.</p>
            ) : (
              <div className="space-y-3">
                {detail.auditHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                  >
                    <p className="font-semibold text-slate-800">{item.action}</p>
                    <p className="text-[11px] text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {showSuspendModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Suspend employee access
            </h2>
            <p className="text-xs text-slate-600">
              Suspending immediately revokes active sessions for this organization.
            </p>
            <textarea
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Reason for suspension..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSuspendModal(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  suspendMutation.isPending || suspendReason.trim().length < 3
                }
                onClick={() => suspendMutation.mutate(suspendReason)}
                className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60"
              >
                Confirm suspend
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function EmployeeProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      }
    >
      <EmployeeProfileContent />
    </Suspense>
  );
}
