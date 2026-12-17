'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  Button,
  DatePresetBar,
  SimpleBarChart,
  formatInr,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function StaffAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('netSales');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [selectedEmployee, setSelectedEmployee] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const query = useQuery({
    queryKey: [
      'analytics',
      'staff-performance',
      preset,
      fromDate,
      toDate,
      search,
      sortBy,
      sortOrder,
      page,
    ],
    queryFn: () =>
      analyticsApi.getEmployeePerformance({
        preset,
        ...(preset === 'CUSTOM' && fromDate && toDate
          ? { fromDate, toDate }
          : {}),
        ...(search ? { search } : {}),
        sortBy,
        sortOrder,
        page,
        limit: 25,
      }),
    enabled: preset !== 'CUSTOM' || Boolean(fromDate && toDate),
  });

  const drilldownQuery = useQuery({
    queryKey: [
      'analytics',
      'staff-transactions',
      selectedEmployee?.id,
      preset,
      fromDate,
      toDate,
    ],
    queryFn: () =>
      analyticsApi.getEmployeeTransactions(selectedEmployee!.id, {
        preset,
        ...(preset === 'CUSTOM' && fromDate && toDate
          ? { fromDate, toDate }
          : {}),
        limit: 25,
      }),
    enabled: Boolean(selectedEmployee?.id),
  });

  const d = query.data;

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
    setPage(1);
  };

  return (
    <WorkspaceShell
      title="Employee Sales & Performance"
      subtitle="Attributed invoice sales, returns, payment collections, credit exposure & contribution %"
      breadcrumbs={[
        { label: 'Analytics', href: '/organization/analytics' },
        { label: 'Staff Performance' },
      ]}
    >
      <AnalyticsNav />
      <DatePresetBar
        preset={preset}
        onPresetChange={(next) => {
          setPreset(next);
          setPage(1);
        }}
        fromDate={fromDate}
        toDate={toDate}
        onCustomDatesChange={(f, t) => {
          setFromDate(f);
          setToDate(t);
          setPage(1);
        }}
        search={search}
        onSearchChange={(s) => {
          setSearch(s);
          setPage(1);
        }}
        exportCategory="EMPLOYEE_PERFORMANCE"
        exportTitle="Employee Sales & Performance Report"
        exportFilters={{ sortBy, sortOrder }}
      />

      {d?.includePerformanceMetrics ? (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-5">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Staff Active</div>
            <div className="text-lg font-semibold mt-1">
              {d.totals.employeeCount}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Gross Sales</div>
            <div className="text-lg font-semibold mt-1">
              {formatInr(d.totals.totalGrossSales)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Net Sales</div>
            <div className="text-lg font-semibold mt-1">
              {formatInr(d.totals.totalNetSales)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Collections</div>
            <div className="text-lg font-semibold mt-1">
              {formatInr(d.totals.totalCollections)}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Credit Outstanding</div>
            <div className="text-lg font-semibold mt-1 text-amber-700">
              {formatInr(d.totals.totalCreditDue)}
            </div>
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex items-center justify-end gap-2">
        <Button
          size="sm"
          variant={viewMode === 'table' ? 'primary' : 'outline'}
          onClick={() => setViewMode('table')}
        >
          Table View
        </Button>
        <Button
          size="sm"
          variant={viewMode === 'chart' ? 'primary' : 'outline'}
          onClick={() => setViewMode('chart')}
        >
          Chart View
        </Button>
      </div>

      {viewMode === 'chart' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <SimpleBarChart
            title="Net Sales by Employee (INR)"
            items={(d?.items ?? []).map((e) => ({
              label: e.employeeName,
              value: e.netSales,
            }))}
          />
          <SimpleBarChart
            title="Collections by Employee (INR)"
            items={(d?.items ?? []).map((e) => ({
              label: e.employeeName,
              value: e.collectionsTotal,
            }))}
          />
        </div>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3 cursor-pointer" onClick={() => toggleSort('employeeName')}>
                  Employee
                </th>
                <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('salesCount')}>
                  Sales
                </th>
                <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('appointmentsHandled')}>
                  Appts
                </th>
                {d?.includePerformanceMetrics ? (
                  <>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('grossSales')}>
                      Gross
                    </th>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('returnsAmount')}>
                      Returns
                    </th>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('netSales')}>
                      Net Sales
                    </th>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('collectionsTotal')}>
                      Collected
                    </th>
                    <th className="py-2 pr-3 text-right">Cash / UPI / Card</th>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('creditBalanceDue')}>
                      Credit Due
                    </th>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('averageBillValue')}>
                      ABV
                    </th>
                    <th className="py-2 pr-3 text-right cursor-pointer" onClick={() => toggleSort('contributionPct')}>
                      Share %
                    </th>
                  </>
                ) : null}
                <th className="py-2 text-right">Drill-down</th>
              </tr>
            </thead>
            <tbody>
              {(d?.items ?? []).map((s) => (
                <tr key={s.employeeId} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="py-2 pr-3 font-medium">
                    {s.employeeName}
                    {s.email ? (
                      <div className="text-[11px] text-slate-400">{s.email}</div>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3 text-right">{s.salesCount}</td>
                  <td className="py-2 pr-3 text-right">{s.appointmentsHandled}</td>
                  {d?.includePerformanceMetrics ? (
                    <>
                      <td className="py-2 pr-3 text-right">{formatInr(s.grossSales)}</td>
                      <td className="py-2 pr-3 text-right text-rose-600">{formatInr(s.returnsAmount)}</td>
                      <td className="py-2 pr-3 text-right font-semibold">{formatInr(s.netSales)}</td>
                      <td className="py-2 pr-3 text-right">{formatInr(s.collectionsTotal)}</td>
                      <td className="py-2 pr-3 text-right text-[11px] text-slate-500">
                        {formatInr(s.cashCollected)} / {formatInr(s.upiCollected)} / {formatInr(s.cardCollected)}
                      </td>
                      <td className="py-2 pr-3 text-right text-amber-700">{formatInr(s.creditBalanceDue)}</td>
                      <td className="py-2 pr-3 text-right">{formatInr(s.averageBillValue)}</td>
                      <td className="py-2 pr-3 text-right">{s.contributionPct}%</td>
                    </>
                  ) : null}
                  <td className="py-2 text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSelectedEmployee({
                          id: s.employeeId,
                          name: s.employeeName,
                        })
                      }
                    >
                      Transactions
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {d && d.totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {d.page} of {d.totalPages} ({d.total} employees)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= d.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {selectedEmployee ? (
        <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Attributed Transactions — {selectedEmployee.name}
            </h3>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedEmployee(null)}
            >
              Close
            </Button>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Sale #</th>
                <th className="py-2 pr-3">Branch</th>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3 text-right">Grand Total</th>
                <th className="py-2 pr-3 text-right">Paid</th>
                <th className="py-2 text-right">Balance Due</th>
              </tr>
            </thead>
            <tbody>
              {(drilldownQuery.data?.items ?? []).map((tx) => (
                <tr key={tx.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{tx.saleNumber}</td>
                  <td className="py-2 pr-3">{tx.branchName}</td>
                  <td className="py-2 pr-3">{tx.customerName}</td>
                  <td className="py-2 pr-3">{tx.paymentStatus}</td>
                  <td className="py-2 pr-3 text-right">{formatInr(tx.grandTotal)}</td>
                  <td className="py-2 pr-3 text-right">{formatInr(tx.paidAmount)}</td>
                  <td className="py-2 text-right">{formatInr(tx.balanceDue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
