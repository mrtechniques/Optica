'use client';

import { ACCOUNT_NATURES } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function AccountGroupsPage() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [nature, setNature] = useState<string>('EXPENSE');
  const [parentGroupId, setParentGroupId] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const groupsQuery = useQuery({
    queryKey: ['accounting', 'groups'],
    queryFn: () => accountingApi.listGroups(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      accountingApi.createGroup({
        code,
        name,
        nature,
        parentGroupId: parentGroupId || undefined,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback(`Created account group ${code} - ${name}.`);
      setCode('');
      setName('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'groups'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create group.');
    },
  });

  const groups = groupsQuery.data ?? [];

  return (
    <WorkspaceShell
      title="Account Groups"
      subtitle="Hierarchical Tally-style account groups"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Groups' }]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Nature</th>
                <th className="py-2 pr-3">Parent</th>
                <th className="py-2 text-right">Ledgers</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{g.code}</td>
                  <td className="py-2 pr-3 font-medium">{g.name}</td>
                  <td className="py-2 pr-3">{g.nature}</td>
                  <td className="py-2 pr-3">{g.parentGroup?.name ?? '-'}</td>
                  <td className="py-2 text-right">{g._count?.ledgers ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 h-fit space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Create Account Group</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. ADMIN_EXP" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Administrative Expenses" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nature</label>
            <Select value={nature} onChange={(e) => setNature(e.target.value)}>
              {ACCOUNT_NATURES.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Parent Group</label>
            <Select value={parentGroupId} onChange={(e) => setParentGroupId(e.target.value)}>
              <option value="">None (Top-level)</option>
              {groups
                .filter((g) => g.nature === nature)
                .map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
            </Select>
          </div>
          <Button
            className="w-full"
            onClick={() => createMutation.mutate()}
            disabled={!code || !name || createMutation.isPending}
          >
            {createMutation.isPending ? 'Creating...' : 'Create Group'}
          </Button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
