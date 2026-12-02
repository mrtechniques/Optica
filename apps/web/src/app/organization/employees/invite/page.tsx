'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { rbacApi } from '@/lib/rbac-api';

export default function InviteEmployeePage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['organization-roles'],
    queryFn: rbacApi.listRoles,
  });

  const branchesQuery = useQuery({
    queryKey: ['organization-branches'],
    queryFn: orgApi.getOrganizationBranches,
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      rbacApi.createInvitation({
        email: email.trim().toLowerCase(),
        roleId,
        branchIds,
      }),
    onSuccess: async (data) => {
      setValidationError(null);
      setCreatedToken(data.token ?? 'INVITATION_SENT');
      await queryClient.invalidateQueries({ queryKey: ['organization-users'] });
    },
  });

  const activeRoles = (rolesQuery.data ?? []).filter(
    (r) => r.isActive && r.code !== 'OWNER',
  );
  const activeBranches = (branchesQuery.data?.branches ?? []).filter(
    (b) => b.isActive,
  );

  const toggleBranch = (id: string) => {
    setBranchIds((prev) =>
      prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id],
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !roleId || branchIds.length === 0) {
      setValidationError(
        'Enter an email, select an initial role, and assign at least one branch.',
      );
      return;
    }
    setValidationError(null);
    inviteMutation.mutate();
  };

  const errorMessage =
    validationError ??
    (inviteMutation.error instanceof ApiClientError
      ? inviteMutation.error.message
      : inviteMutation.error
        ? 'Failed to create invitation.'
        : null);

  return (
    <WorkspaceShell
      title="Invite Employee"
      subtitle="Invite a team member with an initial role and authorized branches"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Employees', href: '/organization/employees' },
        { label: 'Invite' },
      ]}
    >
      <form
        onSubmit={handleSubmit}
        className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
      >
        {errorMessage ? <FormAlert variant="error" message={errorMessage} /> : null}

        {createdToken ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-2">
            <p className="font-semibold">Invitation created for {email}</p>
            {createdToken !== 'INVITATION_SENT' ? (
              <p className="break-all">
                Development invite link:{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono">
                  /accept-invite?token={createdToken}
                </code>
              </p>
            ) : (
              <p>Invitation recorded and queued for delivery.</p>
            )}
          </div>
        ) : null}

        <TextInput
          label="Employee email *"
          type="email"
          placeholder="staff@visioncare.in"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="space-y-1.5">
          <label
            htmlFor="inviteRole"
            className="block text-xs font-medium text-slate-700"
          >
            Initial role *
          </label>
          <select
            id="inviteRole"
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">Select role</option>
            {activeRoles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name} ({role.scope})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">
            Authorized branches *
          </span>
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            {activeBranches.map((b) => (
              <label
                key={b.id}
                className="flex items-center gap-2 text-xs text-slate-800"
              >
                <input
                  type="checkbox"
                  checked={branchIds.includes(b.id)}
                  onChange={() => toggleBranch(b.id)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0f2942]"
                />
                <span>
                  {b.name} ({b.code})
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => router.push('/organization/employees')}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to directory
          </button>
          <button
            type="submit"
            disabled={inviteMutation.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
          >
            {inviteMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            <span>Send invitation</span>
          </button>
        </div>
      </form>
    </WorkspaceShell>
  );
}
