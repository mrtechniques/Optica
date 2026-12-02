'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  GitBranch,
  Loader2,
  MapPin,
  Plus,
  Power,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError, setStoredBranchId } from '@/lib/api-client';
import { BranchItem, orgApi } from '@/lib/org-api';

export default function OrganizationBranchesPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [confirmBranch, setConfirmBranch] = useState<BranchItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const branchesQuery = useQuery({
    queryKey: ['organization-branches'],
    queryFn: orgApi.getOrganizationBranches,
  });

  const orgQuery = useQuery({
    queryKey: ['organization-current'],
    queryFn: orgApi.getCurrentOrganization,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      orgApi.updateBranchStatus(id, isActive),
    onSuccess: async () => {
      setConfirmBranch(null);
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
      await queryClient.invalidateQueries({ queryKey: ['organization-current'] });
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
    },
    onError: (err) => {
      setConfirmBranch(null);
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to update branch status.',
      );
    },
  });

  const switchMutation = useMutation({
    mutationFn: (branchId: string) => orgApi.switchBranch(branchId),
    onSuccess: async (updated) => {
      setStoredBranchId(updated.activeBranchId);
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Unable to switch branch.',
      );
    },
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canCreate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.BRANCHES_CREATE);
  const canUpdate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.BRANCHES_UPDATE);

  const defaultBranchId = orgQuery.data?.organization.defaultBranchId;
  const allBranches = branchesQuery.data?.branches ?? [];
  const filteredBranches = allBranches.filter((b) => {
    if (filter === 'active') return b.isActive;
    if (filter === 'inactive') return !b.isActive;
    return true;
  });

  const maxBranches = branchesQuery.data?.maxBranches ?? null;
  const limitReached =
    maxBranches !== null && allBranches.length >= maxBranches;

  return (
    <WorkspaceShell
      title="Branches"
      subtitle={
        maxBranches === null
          ? `${allBranches.length} branches configured (unlimited plan)`
          : `${allBranches.length} of ${maxBranches} subscription branches used`
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Branches' },
      ]}
      actions={
        canCreate ? (
          <Link
            href="/organization/branches/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add branch</span>
          </Link>
        ) : null
      }
    >
      {actionError ? <FormAlert variant="error" message={actionError} /> : null}

      {limitReached ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Your current subscription plan allows up to {maxBranches} branches.
          Upgrade your plan to add additional locations.
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        {(['all', 'active', 'inactive'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
              filter === tab
                ? 'bg-[#0f2942] text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {branchesQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : filteredBranches.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <GitBranch className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-900">
            No branches match this filter
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create a new branch or change your status filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredBranches.map((branch) => {
            const isCurrent = ctx?.activeBranchId === branch.id;
            const isDefault = defaultBranchId === branch.id;
            return (
              <div
                key={branch.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0f2942]/10 text-[#0f2942]">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div>
                        <Link
                          href={`/organization/branches/${branch.id}`}
                          className="text-sm font-semibold text-slate-900 hover:text-[#0f2942] hover:underline"
                        >
                          {branch.name}
                        </Link>
                        <p className="text-xs text-slate-500">
                          {branch.code} · {branch.branchType.replaceAll('_', ' ')}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        branch.isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {branch.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {branch.isHeadquarters ? (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                        HQ
                      </span>
                    ) : null}
                    {isDefault ? (
                      <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                        Default
                      </span>
                    ) : null}
                    {isCurrent ? (
                      <span className="rounded bg-[#0f2942] px-2 py-0.5 text-[10px] font-medium text-white">
                        Current Context
                      </span>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-slate-600">
                    <div>
                      <span className="text-slate-400">Location: </span>
                      <span>
                        {[branch.city, branch.state].filter(Boolean).join(', ') ||
                          '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      <span>{branch.employeeCount ?? 0} assigned</span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400">Manager: </span>
                      <span>
                        {branch.manager
                          ? `${branch.manager.firstName} ${branch.manager.lastName}`
                          : 'Unassigned'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/organization/branches/${branch.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span>Details</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>

                    {branch.isActive && !isCurrent ? (
                      <button
                        type="button"
                        disabled={switchMutation.isPending}
                        onClick={() => switchMutation.mutate(branch.id)}
                        className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-[#0f2942] hover:bg-slate-50"
                      >
                        Switch here
                      </button>
                    ) : null}
                  </div>

                  {canUpdate ? (
                    <button
                      type="button"
                      onClick={() => setConfirmBranch(branch)}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                        branch.isActive
                          ? 'text-red-700 hover:bg-red-50'
                          : 'text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      <Power className="h-3 w-3" />
                      <span>{branch.isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {confirmBranch ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              {confirmBranch.isActive ? 'Deactivate branch?' : 'Activate branch?'}
            </h2>
            <p className="text-xs leading-5 text-slate-600">
              {confirmBranch.isActive
                ? `Deactivating "${confirmBranch.name}" prevents staff from selecting or operating in this branch while preserving all historical records.`
                : `Activating "${confirmBranch.name}" restores operational access for authorized staff.`}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmBranch(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() =>
                  statusMutation.mutate({
                    id: confirmBranch.id,
                    isActive: !confirmBranch.isActive,
                  })
                }
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium text-white ${
                  confirmBranch.isActive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#0f2942] hover:bg-[#1e3a5f]'
                }`}
              >
                {confirmBranch.isActive ? 'Confirm deactivate' : 'Confirm activate'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
