'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function GstSummaryPage() {
  const [direction, setDirection] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['accounting', 'gst-summary', fromDate, toDate],
    queryFn: () =>
      accountingApi.getGstSummary({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });

  const entriesQuery = useQuery({
    queryKey: ['accounting', 'gst-entries', direction, fromDate, toDate],
    queryFn: () =>
      accountingApi.listGstEntries({
        direction: direction || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });

  const sum = summaryQuery.data;

  return (
    <WorkspaceShell
      title="GST Compliance & Registers"
      subtitle="Output GST, Input Tax Credit (ITC) & Net GST Payable summary"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'GST' }]}
    >
      <AccountingNav />

      <div className="flex flex-wrap gap-3 mb-5">
        <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
        <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
        <Select value={direction} onChange={(e) => setDirection(e.target.value)} className="w-40">
          <option value="">All Directions</option>
          <option value="OUTPUT">Output GST</option>
          <option value="INPUT">Input ITC</option>
        </Select>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Output GST (Sales)</div>
          <div className="text-xl font-semibold mt-1">{formatInr(sum?.output.totalTax ?? 0)}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            CGST {formatInr(sum?.output.cgstAmount ?? 0)} · SGST {formatInr(sum?.output.sgstAmount ?? 0)} · IGST {formatInr(sum?.output.igstAmount ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Input Tax Credit (Purchases)</div>
          <div className="text-xl font-semibold mt-1">{formatInr(sum?.input.totalTax ?? 0)}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            CGST {formatInr(sum?.input.cgstAmount ?? 0)} · SGST {formatInr(sum?.input.sgstAmount ?? 0)} · IGST {formatInr(sum?.input.igstAmount ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Net GST Payable</div>
          <div className="text-xl font-semibold mt-1">{formatInr(sum?.netPayable.totalTax ?? 0)}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            CGST {formatInr(sum?.netPayable.cgstAmount ?? 0)} · SGST {formatInr(sum?.netPayable.sgstAmount ?? 0)} · IGST {formatInr(sum?.netPayable.igstAmount ?? 0)}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Direction</th>
              <th className="py-2 pr-3">Document #</th>
              <th className="py-2 pr-3">Party GSTIN</th>
              <th className="py-2 pr-3 text-right">Taxable</th>
              <th className="py-2 pr-3 text-right">CGST</th>
              <th className="py-2 pr-3 text-right">SGST</th>
              <th className="py-2 pr-3 text-right">IGST</th>
              <th className="py-2 text-right">Total Tax</th>
            </tr>
          </thead>
          <tbody>
            {(entriesQuery.data ?? []).map((e) => (
              <tr key={e.id} className="border-b border-slate-100">
                <td className="py-2 pr-3">{String(e.documentDate).slice(0, 10)}</td>
                <td className="py-2 pr-3 font-medium">{e.direction}</td>
                <td className="py-2 pr-3">{e.documentNumber}</td>
                <td className="py-2 pr-3 font-mono">{e.partyGstin ?? '-'}</td>
                <td className="py-2 pr-3 text-right">{formatInr(e.taxableAmount)}</td>
                <td className="py-2 pr-3 text-right">{formatInr(e.cgstAmount)}</td>
                <td className="py-2 pr-3 text-right">{formatInr(e.sgstAmount)}</td>
                <td className="py-2 pr-3 text-right">{formatInr(e.igstAmount)}</td>
                <td className="py-2 text-right font-medium">{formatInr(e.totalTax)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
