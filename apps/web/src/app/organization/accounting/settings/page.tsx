'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function AccountingSettingsPage() {
  const queryClient = useQueryClient();
  const [fyCode, setFyCode] = useState('');
  const [fyName, setFyName] = useState('');
  const [fyStart, setFyStart] = useState('2026-04-01');
  const [fyEnd, setFyEnd] = useState('2027-03-31');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const yearsQuery = useQuery({
    queryKey: ['accounting', 'fiscal-years'],
    queryFn: () => accountingApi.listFiscalYears(),
  });

  const createFyMutation = useMutation({
    mutationFn: () =>
      accountingApi.createFiscalYear({
        code: fyCode,
        name: fyName,
        startDate: fyStart,
        endDate: fyEnd,
        isCurrent: true,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback(`Fiscal year ${fyCode} created with monthly periods.`);
      setFyCode('');
      setFyName('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'fiscal-years'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create fiscal year.');
    },
  });

  const periodMutation = useMutation({
    mutationFn: ({ periodId, action }: { periodId: string; action: 'lock' | 'reopen' }) =>
      action === 'lock'
        ? accountingApi.lockPeriod(periodId, 'Locked via Accounting Settings')
        : accountingApi.reopenPeriod(periodId, 'Reopened via Accounting Settings'),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Accounting period status updated.');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'fiscal-years'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to update period.');
    },
  });

  return (
    <WorkspaceShell
      title="Fiscal Years & Accounting Periods"
      subtitle="Manage financial years, monthly period locks & reopening"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Settings' }]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {(yearsQuery.data ?? []).map((fy) => (
            <div key={fy.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-semibold">
                    {fy.name} ({fy.code})
                  </h3>
                  <div className="text-xs text-slate-500">
                    {String(fy.startDate).slice(0, 10)} to {String(fy.endDate).slice(0, 10)}
                    {fy.isCurrent ? ' · Current' : ''}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {fy.periods.map((p) => (
                  <div
                    key={p.id}
                    className="rounded border border-slate-200 p-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium">{p.name}</div>
                      <div className="text-[11px] text-slate-500">{p.status}</div>
                    </div>
                    {p.status === 'OPEN' ? (
                      <button
                        type="button"
                        onClick={() => periodMutation.mutate({ periodId: p.id, action: 'lock' })}
                        className="text-amber-700 hover:underline font-medium"
                      >
                        Lock
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => periodMutation.mutate({ periodId: p.id, action: 'reopen' })}
                        className="text-[#0f2942] hover:underline font-medium"
                      >
                        Reopen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 h-fit space-y-3">
          <h3 className="text-sm font-semibold">Create Fiscal Year</h3>
          <Input placeholder="Code (e.g. FY2027-28)" value={fyCode} onChange={(e) => setFyCode(e.target.value)} />
          <Input placeholder="Name (e.g. Financial Year 2027-28)" value={fyName} onChange={(e) => setFyName(e.target.value)} />
          <Input type="date" value={fyStart} onChange={(e) => setFyStart(e.target.value)} />
          <Input type="date" value={fyEnd} onChange={(e) => setFyEnd(e.target.value)} />
          <Button
            className="w-full"
            onClick={() => createFyMutation.mutate()}
            disabled={!fyCode || !fyName || createFyMutation.isPending}
          >
            Create Fiscal Year
          </Button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
