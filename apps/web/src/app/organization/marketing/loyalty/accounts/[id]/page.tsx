'use client';

import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface AccountDetail {
  id: string;
  accountNumber: string;
  pointsBalance: number;
  customer: { id: string; displayName: string };
  ledgerEntries: Array<{
    id: string;
    transactionType: string;
    pointsCredited: number;
    pointsDebited: number;
    description: string | null;
    createdAt: string;
  }>;
}

function AccountDetailContent() {
  const params = useParams<{ id: string }>();
  const [account, setAccount] = useState<AccountDetail | null>(null);
  const [pointsDelta, setPointsDelta] = useState('50');
  const [reason, setReason] = useState('');
  const [reconcileMsg, setReconcileMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AccountDetail>(`/marketing/loyalty/accounts/${params.id}`)
      .then((res) => {
        if (active) setAccount(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load account');
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function adjust(e: React.FormEvent) {
    e.preventDefault();
    if (!account) return;
    setError(null);
    try {
      await apiRequest('/marketing/loyalty/adjust', {
        method: 'POST',
        body: {
          customerId: account.customer.id,
          pointsDelta: Number(pointsDelta),
          reason,
        },
      });
      setReason('');
      const refreshed = await apiRequest<AccountDetail>(
        `/marketing/loyalty/accounts/${params.id}`,
      );
      setAccount(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed');
    }
  }

  async function reconcile() {
    const res = await apiRequest<{
      isConsistent: boolean;
      netLedger: number;
      cachedBalance: number;
    }>(`/marketing/loyalty/accounts/${params.id}/reconcile`);
    setReconcileMsg(
      res.isConsistent
        ? `Reconciled OK (ledger=${res.netLedger}, balance=${res.cachedBalance})`
        : `Discrepancy detected! ledger=${res.netLedger}, balance=${res.cachedBalance}`,
    );
  }

  return (
    <WorkspaceShell title="Loyalty Account Detail">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        {reconcileMsg ? (
          <div className="rounded border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
            {reconcileMsg}
          </div>
        ) : null}

        {!account ? (
          <div className="text-sm text-slate-500">Loading account...</div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4">
              <div>
                <div className="font-bold">{account.customer.displayName}</div>
                <div className="text-xs text-slate-500">
                  {account.accountNumber} · Balance: {account.pointsBalance} pts
                </div>
              </div>
              <button
                type="button"
                onClick={reconcile}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Reconcile Ledger
              </button>
            </div>

            <form
              onSubmit={adjust}
              className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-4"
            >
              <input
                type="number"
                value={pointsDelta}
                onChange={(e) => setPointsDelta(e.target.value)}
                className="w-28 rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
              <input
                required
                minLength={5}
                placeholder="Adjustment reason..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="flex-1 rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="rounded bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Post Adjustment
              </button>
            </form>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function OrganizationLoyaltyAccountDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <AccountDetailContent />
    </Suspense>
  );
}
