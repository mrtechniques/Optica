'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function AccountingDashboardPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['accounting', 'settings'],
    queryFn: () => accountingApi.getSettings(),
  });

  const dashboardQuery = useQuery({
    queryKey: ['accounting', 'dashboard'],
    queryFn: () => accountingApi.getDashboard(),
  });

  const setupMutation = useMutation({
    mutationFn: () => accountingApi.setup({ financialYearStartMonth: 4 }),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(
        `Accounting initialized with ${res.groupsCount} groups and ${res.createdLedgers} standard ledgers.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['accounting'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to initialize accounting.',
      );
    },
  });

  const kpis = dashboardQuery.data?.kpis;
  const recent = dashboardQuery.data?.recentVouchers ?? [];

  return (
    <WorkspaceShell
      title="Accounting & Finance"
      subtitle="Double-entry ledger, GST registers, banking & financial statements"
      breadcrumbs={[{ label: 'Accounting' }]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {settingsQuery.data && !settingsQuery.data.isInitialized ? (
        <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-amber-900">
              Initialize Chart of Accounts &amp; Fiscal Year
            </h2>
            <p className="text-xs text-amber-800 mt-0.5">
              Set up the standard Indian optical retail &amp; clinic Chart of Accounts, GST ledgers,
              and current Financial Year (Apr–Mar).
            </p>
          </div>
          <Button
            onClick={() => setupMutation.mutate()}
            disabled={setupMutation.isPending}
          >
            {setupMutation.isPending ? 'Initializing...' : 'Initialize Accounting'}
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Cash + Bank Balance</div>
          <div className="text-xl font-semibold text-slate-900 mt-1">
            {formatInr((kpis?.cashBalance ?? 0) + (kpis?.bankBalance ?? 0))}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Cash {formatInr(kpis?.cashBalance ?? 0)} · Bank {formatInr(kpis?.bankBalance ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Receivables / Payables</div>
          <div className="text-xl font-semibold text-slate-900 mt-1">
            {formatInr(kpis?.receivablesBalance ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Payables: {formatInr(kpis?.payablesBalance ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Posted Sales Revenue</div>
          <div className="text-xl font-semibold text-slate-900 mt-1">
            {formatInr(kpis?.salesRevenue ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Net GST Payable: {formatInr(kpis?.netGstPayable ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Vouchers</div>
          <div className="text-xl font-semibold text-slate-900 mt-1">
            {kpis?.postedVouchersCount ?? 0} Posted
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {kpis?.draftVouchersCount ?? 0} Draft · {kpis?.pendingApprovalCount ?? 0} Pending
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">Recent Vouchers</h3>
            <Link
              href="/organization/accounting/vouchers/new"
              className="text-xs font-medium text-[#0f2942] hover:underline"
            >
              + New Voucher
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3">Voucher #</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {recent.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No vouchers recorded yet.
                    </td>
                  </tr>
                ) : (
                  recent.map((v) => (
                    <tr key={v.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium">
                        <Link
                          href={`/organization/accounting/vouchers/${v.id}`}
                          className="text-[#0f2942] hover:underline"
                        >
                          {v.voucherNumber}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">{v.voucherType}</td>
                      <td className="py-2 pr-3">{String(v.voucherDate).slice(0, 10)}</td>
                      <td className="py-2 pr-3">{v.status}</td>
                      <td className="py-2 text-right font-medium">{formatInr(v.totalDebit)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Financial Statements</h3>
          {[
            { href: '/organization/accounting/reports/trial-balance', label: 'Trial Balance' },
            { href: '/organization/accounting/reports/profit-loss', label: 'Profit & Loss' },
            { href: '/organization/accounting/reports/balance-sheet', label: 'Balance Sheet' },
            { href: '/organization/accounting/reports/cash-flow', label: 'Cash Flow' },
            { href: '/organization/accounting/reports/day-book', label: 'Day Book' },
            { href: '/organization/accounting/gst', label: 'GST Summary & Registers' },
            { href: '/organization/accounting/banking/reconciliation', label: 'Bank Reconciliation' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="block rounded-md border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
