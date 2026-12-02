'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Edit3,
  Loader2,
  Power,
  UserCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError, setStoredBranchId } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';

function BranchDetailContent() {
  const params = useParams<{ branchId: string }>();
  const branchId = params.branchId;
  const queryClient = useQueryClient();

  const [selectedManagerId, setSelectedManagerId] = useState<string>('');
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const branchQuery = useQuery({
    queryKey: ['branch-detail', branchId],
    queryFn: () => orgApi.getBranch(branchId),
  });

  const employeesQuery = useQuery({
    queryKey: ['branch-employees', branchId],
    queryFn: () => orgApi.getBranchEmployees(branchId),
  });

  const membersQuery = useQuery({
    queryKey: ['organization-members'],
    queryFn: orgApi.getOrganizationMembers,
  });

  const statusMutation = useMutation({
    mutationFn: (isActive: boolean) =>
      orgApi.updateBranchStatus(branchId, isActive),
    onSuccess: async (updated) => {
      setConfirmToggle(false);
      setErrorMsg(null);
      setFeedback(
        `Branch "${updated.name}" is now ${updated.isActive ? 'active' : 'inactive'}.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['branch-detail', branchId] });
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
    },
    onError: (err) => {
      setConfirmToggle(false);
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Status update failed.',
      );
    },
  });

  const managerMutation = useMutation({
    mutationFn: (userId: string) => orgApi.assignBranchManager(branchId, userId),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Branch manager updated successfully.');
      await queryClient.invalidateQueries({ queryKey: ['branch-detail', branchId] });
      await queryClient.invalidateQueries({ queryKey: ['branch-employees', branchId] });
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to assign branch manager.',
      );
    },
  });

  const setDefaultMutation = useMutation({
    mutationFn: () => orgApi.updateBranch(branchId, { setAsDefault: true }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Organization default branch updated.');
      await queryClient.invalidateQueries({ queryKey: ['branch-detail', branchId] });
      await queryClient.invalidateQueries({ queryKey: ['organization-current'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to set default branch.',
      );
    },
  });

  const switchMutation = useMutation({
    mutationFn: () => orgApi.switchBranch(branchId),
    onSuccess: async (updated) => {
      setStoredBranchId(updated.activeBranchId);
      setErrorMsg(null);
      setFeedback(`Switched active branch context to ${updated.activeBranchName}.`);
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
    },
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canUpdate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.BRANCHES_UPDATE);

  const branch = branchQuery.data;
  const employees = employeesQuery.data ?? [];
  const members = membersQuery.data ?? [];

  return (
    <WorkspaceShell
      title={branch ? branch.name : 'Branch Details'}
      subtitle={
        branch
          ? `${branch.code} · ${branch.branchType.replaceAll('_', ' ')}`
          : 'Loading branch details...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Branches', href: '/organization/branches' },
        { label: branch?.code ?? 'Details' },
      ]}
      actions={
        branch ? (
          <>
            {branch.isActive && ctx?.activeBranchId !== branch.id ? (
              <button
                type="button"
                onClick={() => switchMutation.mutate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Switch to branch</span>
              </button>
            ) : null}
            {canUpdate ? (
              <>
                <Link
                  href={`/organization/branches/${branch.id}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit branch</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirmToggle(true)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium ${
                    branch.isActive
                      ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                      : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{branch.isActive ? 'Deactivate' : 'Activate'}</span>
                </button>
              </>
            ) : null}
          </>
        ) : null
      }
    >
      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {branchQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : branchQuery.error || !branch ? (
        <FormAlert
          variant="error"
          message={
            branchQuery.error instanceof ApiClientError
              ? branchQuery.error.message
              : 'Branch not found or access denied.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Branch Information
              </h2>
              <div className="flex items-center gap-2">
                {branch.isDefault ? (
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                    Default Branch
                  </span>
                ) : canUpdate && branch.isActive ? (
                  <button
                    type="button"
                    disabled={setDefaultMutation.isPending}
                    onClick={() => setDefaultMutation.mutate()}
                    className="rounded border border-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Set as default
                  </button>
                ) : null}
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    branch.isActive
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {branch.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Contact Person</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {branch.contactPerson ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Phone / Email</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {[branch.phone, branch.email].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Address</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {[
                    branch.addressLine1,
                    branch.addressLine2,
                    branch.city,
                    branch.state,
                    branch.postalCode,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Branch GSTIN</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {branch.gstin ?? 'Uses organization setting / N/A'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Opening Date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {branch.openingDate
                    ? new Date(branch.openingDate).toLocaleDateString()
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Headquarters</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {branch.isHeadquarters ? 'Yes' : 'No'}
                </dd>
              </div>
            </dl>

            <div className="border-t border-slate-100 pt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#0f2942]" />
                  <span>Assigned Employees ({employees.length})</span>
                </h3>
                <Link
                  href="/organization/employees"
                  className="text-xs font-medium text-[#0f2942] hover:underline"
                >
                  Manage allocations
                </Link>
              </div>

              {employees.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No employees explicitly allocated to this branch yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {employees.map((emp) => (
                    <div
                      key={emp.userId}
                      className="flex items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-medium text-slate-900">
                          {emp.firstName} {emp.lastName}
                        </p>
                        <p className="text-slate-500">{emp.email}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {emp.isManager ? (
                          <span className="rounded bg-[#0f2942]/10 px-2 py-0.5 text-[10px] font-medium text-[#0f2942]">
                            Manager
                          </span>
                        ) : null}
                        {emp.roles.map((r) => (
                          <span
                            key={`${emp.userId}-${r.id}`}
                            className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                          >
                            {r.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 h-fit">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#0f2942]" />
              <span>Branch Manager</span>
            </h2>

            {branch.manager ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-900">
                  {branch.manager.firstName} {branch.manager.lastName}
                </p>
                <p className="text-slate-500">{branch.manager.email}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-500">No branch manager assigned.</p>
            )}

            {canUpdate ? (
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <label
                  htmlFor="assignManagerSelect"
                  className="block text-xs font-medium text-slate-700"
                >
                  Assign / change manager
                </label>
                <select
                  id="assignManagerSelect"
                  value={selectedManagerId || branch.managerId || ''}
                  onChange={(e) => setSelectedManagerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                >
                  <option value="">Select organization member</option>
                  {members.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.firstName} {m.lastName} ({m.email})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={
                    managerMutation.isPending ||
                    !(selectedManagerId || branch.managerId)
                  }
                  onClick={() => {
                    const targetId = selectedManagerId || branch.managerId;
                    if (targetId) managerMutation.mutate(targetId);
                  }}
                  className="w-full rounded-lg bg-[#0f2942] px-3 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
                >
                  {managerMutation.isPending ? 'Saving...' : 'Save manager'}
                </button>
              </div>
            ) : null}
          </section>
        </div>
      )}

      {confirmToggle && branch ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              {branch.isActive ? 'Deactivate branch?' : 'Activate branch?'}
            </h2>
            <p className="text-xs leading-5 text-slate-600">
              {branch.isActive
                ? `Deactivating "${branch.name}" blocks operational access while preserving historical records.`
                : `Activating "${branch.name}" restores operational access.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmToggle(false)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate(!branch.isActive)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium text-white ${
                  branch.isActive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#0f2942] hover:bg-[#1e3a5f]'
                }`}
              >
                {branch.isActive ? 'Confirm deactivate' : 'Confirm activate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function BranchDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      }
    >
      <BranchDetailContent />
    </Suspense>
  );
}
