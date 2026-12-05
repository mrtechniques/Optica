'use client';

import { ACCOUNT_NATURES, ACCOUNT_SUBTYPES } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function ChartOfAccountsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [natureFilter, setNatureFilter] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState('');
  const [nature, setNature] = useState<string>('EXPENSE');
  const [subtype, setSubtype] = useState<string>('INDIRECT_EXPENSE');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const groupsQuery = useQuery({
    queryKey: ['accounting', 'groups'],
    queryFn: () => accountingApi.listGroups(),
  });

  const accountsQuery = useQuery({
    queryKey: ['accounting', 'accounts', natureFilter, search],
    queryFn: () =>
      accountingApi.listAccounts({
        nature: natureFilter || undefined,
        search: search || undefined,
      }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      accountingApi.createAccount({
        groupId,
        code,
        name,
        nature,
        subtype,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback(`Created ledger account ${code} - ${name}.`);
      setCode('');
      setName('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'accounts'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create ledger.');
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => accountingApi.deactivateAccount(id),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Ledger account deactivated.');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'accounts'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to deactivate ledger.');
    },
  });

  const groups = groupsQuery.data ?? [];
  const filteredGroups = groups.filter((g) => g.nature === nature);

  return (
    <WorkspaceShell
      title="Chart of Accounts"
      subtitle="Manage general ledger accounts across Assets, Liabilities, Equity, Income & Expenses"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Accounts' }]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap gap-3 mb-4">
            <Input
              placeholder="Search code or name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="max-w-xs"
            />
            <Select
              value={natureFilter}
              onChange={(e) => setNatureFilter(e.target.value)}
              className="max-w-[180px]"
            >
              <option value="">All Natures</option>
              {ACCOUNT_NATURES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Ledger Name</th>
                  <th className="py-2 pr-3">Group</th>
                  <th className="py-2 pr-3">Nature</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {(accountsQuery.data ?? []).map((acc) => (
                  <tr key={acc.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-mono">{acc.code}</td>
                    <td className="py-2 pr-3 font-medium text-slate-900">
                      {acc.name}
                      {acc.isSystem ? (
                        <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                          SYSTEM
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3">{acc.group?.name ?? '-'}</td>
                    <td className="py-2 pr-3">{acc.nature}</td>
                    <td className="py-2 pr-3">
                      {acc.isActive ? (
                        <span className="text-emerald-700 font-medium">Active</span>
                      ) : (
                        <span className="text-slate-400">Inactive</span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {!acc.isSystem && acc.isActive ? (
                        <button
                          type="button"
                          onClick={() => deactivateMutation.mutate(acc.id)}
                          className="text-rose-600 hover:underline"
                        >
                          Deactivate
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 h-fit">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Create Ledger Account</h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. 6105" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Showroom Electricity"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nature</label>
              <Select
                value={nature}
                onChange={(e) => {
                  setNature(e.target.value);
                  setGroupId('');
                }}
              >
                {ACCOUNT_NATURES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account Group</label>
              <Select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
                <option value="">Select group...</option>
                {filteredGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.code} - {g.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subtype</label>
              <Select value={subtype} onChange={(e) => setSubtype(e.target.value)}>
                {ACCOUNT_SUBTYPES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              className="w-full"
              onClick={() => createMutation.mutate()}
              disabled={!code || !name || !groupId || createMutation.isPending}
            >
              {createMutation.isPending ? 'Creating...' : 'Create Ledger'}
            </Button>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
