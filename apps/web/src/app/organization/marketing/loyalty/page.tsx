'use client';

import Link from 'next/link';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

export default function OrganizationLoyaltyConsolePage() {
  return (
    <WorkspaceShell title="Loyalty Programme Console">
      <div className="grid gap-4 p-6 sm:grid-cols-3">
        <Link
          href="/organization/marketing/loyalty/settings"
          className="rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-400"
        >
          <div className="font-semibold">Programme Rules & Settings</div>
          <div className="mt-1 text-xs text-slate-500">
            Configure earn rate, point monetary value, expiry, and limits.
          </div>
        </Link>
        <Link
          href="/organization/marketing/loyalty/accounts"
          className="rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-400"
        >
          <div className="font-semibold">Customer Loyalty Accounts</div>
          <div className="mt-1 text-xs text-slate-500">
            Inspect balances, reconcile ledgers, and post manual adjustments.
          </div>
        </Link>
        <Link
          href="/organization/marketing/loyalty/transactions"
          className="rounded-lg border border-slate-200 bg-white p-5 hover:border-slate-400"
        >
          <div className="font-semibold">Immutable Ledger</div>
          <div className="mt-1 text-xs text-slate-500">
            Audit all points earned, redeemed, reversed, and expired.
          </div>
        </Link>
      </div>
    </WorkspaceShell>
  );
}
