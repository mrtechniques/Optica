'use client';

import { useQuery } from '@tanstack/react-query';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function PayablesAgingPage() {
  const query = useQuery({
    queryKey: ['accounting', 'payables-aging'],
    queryFn: () => accountingApi.getPayablesAging(),
  });

  const b = query.data?.buckets;

  return (
    <WorkspaceShell
      title="Accounts Payable Aging"
      subtitle="Supplier bills & laboratory payables bucketed by age"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Payables' }]}
    >
      <AccountingNav />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">0–30 Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d0_30 ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">31–60 Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d31_60 ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">61–90 Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d61_90 ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">90+ Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d90Plus ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-900 text-white p-3">
          <div className="text-xs text-slate-300">Total Payable</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.total ?? 0)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Invoice #</th>
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Supplier</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3 text-right">Age (Days)</th>
              <th className="py-2 text-right">Grand Total</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items ?? []).map((item) => (
              <tr key={item.supplierInvoiceId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{item.supplierInvoiceNumber}</td>
                <td className="py-2 pr-3">{String(item.invoiceDate).slice(0, 10)}</td>
                <td className="py-2 pr-3">{item.supplierName}</td>
                <td className="py-2 pr-3">{item.accountingExportStatus}</td>
                <td className="py-2 pr-3 text-right">{item.ageDays}</td>
                <td className="py-2 text-right font-semibold">{formatInr(item.grandTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
