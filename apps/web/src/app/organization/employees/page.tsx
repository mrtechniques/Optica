'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { OrganizationMemberItem, orgApi } from '@/lib/org-api';

export default function OrganizationEmployeesPage() {
  const queryClient = useQueryClient();
  const [editingMember, setEditingMember] =
    useState<OrganizationMemberItem | null>(null);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [isManagerFlag, setIsManagerFlag] = useState(false);
  const [defaultBranchId, setDefaultBranchId] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const employeesQuery = useQuery({
    queryKey: ['organization-employees'],
    queryFn: orgApi.listEmployees,
  });

  const branchesQuery = useQuery({
    queryKey: ['organization-branches'],
    queryFn: orgApi.getOrganizationBranches,
  });

  const assignMutation = useMutation({
    mutationFn: ({
      userId,
      branchIds,
      isManager,
      defaultBranch,
    }: {
      userId: string;
      branchIds: string[];
      isManager: boolean;
      defaultBranch?: string;
    }) =>
      orgApi.assignEmployeeBranches(userId, {
        branchIds,
        isManager,
        ...(defaultBranch ? { defaultBranchId: defaultBranch } : {}),
      }),
    onSuccess: async () => {
      setEditingMember(null);
      setErrorMsg(null);
      setFeedback('Employee branch allocation updated.');
      await queryClient.invalidateQueries({ queryKey: ['organization-employees'] });
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to assign branches.',
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: ({ userId, branchId }: { userId: string; branchId: string }) =>
      orgApi.removeEmployeeBranch(userId, branchId),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Employee removed from branch.');
      await queryClient.invalidateQueries({ queryKey: ['organization-employees'] });
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to remove branch assignment.',
      );
    },
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canManage =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.USERS_UPDATE);

  const employees = employeesQuery.data ?? [];
  const activeBranches = (branchesQuery.data?.branches ?? []).filter(
    (b) => b.isActive,
  );

  const openEditor = (member: OrganizationMemberItem) => {
    setEditingMember(member);
    setSelectedBranches(member.branches.map((b) => b.branchId));
    setIsManagerFlag(member.branches.some((b) => b.isManager));
    setDefaultBranchId(member.defaultBranchId ?? '');
    setErrorMsg(null);
  };

  const toggleBranch = (branchId: string) => {
    setSelectedBranches((prev) =>
      prev.includes(branchId)
        ? prev.filter((id) => id !== branchId)
        : [...prev, branchId],
    );
  };

  return (
    <WorkspaceShell
      title="Employees & Branch Allocation"
      subtitle="View organization members and assign staff or managers across multiple authorized branches"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Employees' },
      ]}
    >
      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {employeesQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : employees.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Users className="mx-auto h-6 w-6 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-900">
            No organization members found
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Roles</th>
                  <th className="px-4 py-3 font-semibold">Assigned Branches</th>
                  {canManage ? (
                    <th className="px-4 py-3 text-right font-semibold">
                      Actions
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp.userId} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {emp.firstName} {emp.lastName}
                        {emp.isOwner ? (
                          <span className="ml-2 rounded bg-[#0f2942]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#0f2942]">
                            Owner (All Branches)
                          </span>
                        ) : null}
                      </p>
                      <p className="text-slate-500">{emp.email}</p>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {emp.roles.map((r) => (
                          <span
                            key={`${emp.userId}-${r.id}-${r.branchId ?? 'org'}`}
                            className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {r.name}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      {emp.isOwner ? (
                        <span className="text-slate-600">
                          All active organization branches
                        </span>
                      ) : emp.branches.length === 0 ? (
                        <span className="text-slate-400">No branches assigned</span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {emp.branches.map((b) => (
                            <span
                              key={b.branchId}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                            >
                              <span>
                                {b.name} ({b.code})
                                {b.isManager ? ' · Mgr' : ''}
                              </span>
                              {canManage ? (
                                <button
                                  type="button"
                                  title="Remove from branch"
                                  onClick={() =>
                                    removeMutation.mutate({
                                      userId: emp.userId,
                                      branchId: b.branchId,
                                    })
                                  }
                                  className="text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>

                    {canManage ? (
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEditor(emp)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Assign branches</span>
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingMember ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Assign branches for {editingMember.firstName}{' '}
                {editingMember.lastName}
              </h2>
              <p className="text-xs text-slate-500">{editingMember.email}</p>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-2 rounded-lg border border-slate-200 p-3">
              {activeBranches.map((b) => (
                <label
                  key={b.id}
                  className="flex items-center justify-between rounded px-2 py-1.5 text-xs hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedBranches.includes(b.id)}
                      onChange={() => toggleBranch(b.id)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0f2942]"
                    />
                    <span className="font-medium text-slate-900">
                      {b.name} ({b.code})
                    </span>
                  </span>
                  <span className="text-slate-400">{b.city ?? ''}</span>
                </label>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isManagerFlag}
                onChange={(e) => setIsManagerFlag(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0f2942]"
              />
              <span>Grant branch manager flag on selected branches</span>
            </label>

            <div className="space-y-1">
              <label
                htmlFor="empDefaultBranch"
                className="block text-xs font-medium text-slate-700"
              >
                Default branch (optional)
              </label>
              <select
                id="empDefaultBranch"
                value={defaultBranchId}
                onChange={(e) => setDefaultBranchId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="">Keep existing</option>
                {activeBranches
                  .filter((b) => selectedBranches.includes(b.id))
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  assignMutation.isPending || selectedBranches.length === 0
                }
                onClick={() =>
                  assignMutation.mutate({
                    userId: editingMember.userId,
                    branchIds: selectedBranches,
                    isManager: isManagerFlag,
                    defaultBranch:
                      defaultBranchId &&
                      selectedBranches.includes(defaultBranchId)
                        ? defaultBranchId
                        : undefined,
                  })
                }
                className="rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
              >
                {assignMutation.isPending ? 'Saving...' : 'Save allocation'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
