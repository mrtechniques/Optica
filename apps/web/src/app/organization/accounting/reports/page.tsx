'use client';

import Link from 'next/link';
import { AccountingNav, Button, Input, Select } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

const REPORTS = [
  {
    href: '/organization/accounting/reports/trial-balance',
    title: 'Trial Balance',
    desc: 'Opening, period movements & closing debit/credit balances for all ledgers.',
  },
  {
    href: '/organization/accounting/reports/profit-loss',
    title: 'Profit & Loss Statement',
    desc: 'Income vs. Expenses and net profit/loss for the selected date range.',
  },
  {
    href: '/organization/accounting/reports/balance-sheet',
    title: 'Balance Sheet',
    desc: 'Assets, Liabilities, Equity & current-period retained earnings.',
  },
  {
    href: '/organization/accounting/reports/cash-flow',
    title: 'Cash Flow Statement',
    desc: 'Inflows and outflows across Cash & Bank ledgers.',
  },
  {
    href: '/organization/accounting/reports/day-book',
    title: 'Day Book',
    desc: 'Chronological register of all posted accounting vouchers.',
  },
  {
    href: '/organization/accounting/ledgers',
    title: 'General Ledger Statement',
    desc: 'Detailed ledger-wise transaction history with running balance.',
  },
];

export default function AccountingReportsHubPage() {
  return (
    <WorkspaceShell
      title="Financial Reports"
      subtitle="Real-time Tally-style financial statements & registers"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Reports' }]}
    >
      <AccountingNav />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {REPORTS.map((r) => (
          <Link
            key={r.href}
            href={r.href}
            className="rounded-lg border border-slate-200 bg-white p-5 hover:border-[#0f2942] transition"
          >
            <h3 className="text-sm font-semibold text-slate-900">{r.title}</h3>
            <p className="text-xs text-slate-500 mt-1">{r.desc}</p>
          </Link>
        ))}
      </div>
    </WorkspaceShell>
  );
}
