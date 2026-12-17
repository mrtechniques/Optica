'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  DatePresetBar,
  Select,
  SimpleBarChart,
  formatInr,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function SalesAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [groupBy, setGroupBy] = useState<'day' | 'week' | 'month'>('day');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: [
      'analytics',
      'sales',
      preset,
      fromDate,
      toDate,
      groupBy,
      paymentMethod,
      search,
    ],
    queryFn: () =>
      analyticsApi.getSales({
        preset,
        ...(preset === 'CUSTOM' && fromDate && toDate
          ? { fromDate, toDate }
          : {}),
        groupBy,
        ...(paymentMethod ? { paymentMethod } : {}),
        ...(search ? { search } : {}),
      }),
    enabled: preset !== 'CUSTOM' || Boolean(fromDate && toDate),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Sales Analytics"
      subtitle="Revenue, product performance, payment methods, credit exposure & returns"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Sales' }]}
    >
      <AnalyticsNav />
      <DatePresetBar
        preset={preset}
        onPresetChange={setPreset}
        fromDate={fromDate}
        toDate={toDate}
        onCustomDatesChange={(f, t) => {
          setFromDate(f);
          setToDate(t);
        }}
        search={search}
        onSearchChange={setSearch}
        exportCategory="SALES"
        exportTitle="Sales Analytics"
        exportFilters={{ groupBy, ...(paymentMethod ? { paymentMethod } : {}) }}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-600">Trend Grouping:</span>
          <Select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as 'day' | 'week' | 'month')}
            className="w-32"
          >
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-medium text-slate-600">Payment Method:</span>
          <Select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="w-40"
          >
            <option value="">All Methods</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="CHEQUE">Cheque</option>
            <option value="STORE_CREDIT">Store Credit</option>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Gross Sales</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.grossSales ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Net After Returns</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.netSalesAfterReturns ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Avg Order Value</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.averageOrderValue ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Credit Outstanding</div>
          <div className="text-lg font-semibold mt-1 text-amber-700">
            {formatInr(d?.summary.totalBalanceDue ?? 0)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <SimpleBarChart
          title="Payment Method Distribution"
          items={(d?.byPaymentMethod ?? []).map((p) => ({ label: p.paymentMethod, value: p.amount }))}
        />
        <SimpleBarChart
          title="Sales by Optical Product Type"
          items={(d?.byProductType ?? []).map((p) => ({ label: p.productType, value: p.revenue }))}
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">Top Selling Products (Historical Snapshot)</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Product</th>
              <th className="py-2 pr-3">SKU</th>
              <th className="py-2 pr-3 text-right">Qty</th>
              <th className="py-2 text-right">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {(d?.topProducts ?? []).map((p) => (
              <tr key={p.productId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{p.name}</td>
                <td className="py-2 pr-3 font-mono">{p.sku ?? '-'}</td>
                <td className="py-2 pr-3 text-right">{p.quantity}</td>
                <td className="py-2 text-right font-semibold">{formatInr(p.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
