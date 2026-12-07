'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  AnalyticsNav,
  formatInr,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function PilotOperationsPage() {
  const query = useQuery({
    queryKey: ['analytics', 'pilot-operations'],
    queryFn: () => analyticsApi.getPilotOperations(),
    refetchInterval: 30_000,
  });

  const d = query.data;

  const cards = [
    {
      label: "Today's Sales",
      value: `${d?.dailySalesCount ?? 0} bills · ${formatInr(d?.dailySalesAmount ?? 0)}`,
      href: '/organization/sales',
    },
    {
      label: "Today's Collections",
      value: formatInr(d?.dailyCollectionsAmount ?? 0),
      href: '/organization/sales/payments',
    },
    {
      label: 'Outstanding Receivables',
      value: `${formatInr(d?.outstandingCustomerBalances ?? 0)} (${d?.pendingPaymentsCount ?? 0} bills)`,
      href: '/organization/accounting/receivables',
    },
    {
      label: 'Low Stock Alerts',
      value: `${d?.lowStockAlertsCount ?? 0} SKU(s)`,
      href: '/organization/inventory/low-stock',
      warn: (d?.lowStockAlertsCount ?? 0) > 0,
    },
    {
      label: 'Expiring Stock (30d)',
      value: `${d?.expiringStockCount ?? 0} batch(es)`,
      href: '/organization/inventory/batches',
      warn: (d?.expiringStockCount ?? 0) > 0,
    },
    {
      label: 'Pending Purchase Orders',
      value: `${d?.pendingPurchaseOrdersCount ?? 0} PO(s)`,
      href: '/organization/procurement/purchase-orders',
    },
    {
      label: 'Pending Spectacle Orders',
      value: `${d?.pendingSpectacleOrdersCount ?? 0} order(s)`,
      href: '/organization/orders',
    },
    {
      label: 'Lab Delays (Overdue)',
      value: `${d?.labDelaysCount ?? 0} lab order(s)`,
      href: '/organization/lab-orders',
      warn: (d?.labDelaysCount ?? 0) > 0,
    },
    {
      label: "Today's Appointments",
      value: `${d?.todaysAppointmentsCount ?? 0} booked`,
      href: '/organization/clinic/appointments',
    },
    {
      label: 'Failed Notifications',
      value: `${d?.failedNotificationsCount ?? 0} failed/retrying`,
      href: '/organization/notifications/history',
      warn: (d?.failedNotificationsCount ?? 0) > 0,
    },
  ];

  return (
    <WorkspaceShell
      title="Pilot Operations Monitor"
      subtitle={`Live store & clinic operational health for ${d?.date ?? 'today'}`}
      breadcrumbs={[
        { label: 'Analytics', href: '/organization/analytics' },
        { label: 'Pilot Ops' },
      ]}
    >
      <AnalyticsNav />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {cards.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className={`rounded-lg border p-4 transition hover:border-[#0f2942] ${
              c.warn
                ? 'border-amber-300 bg-amber-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="text-xs text-slate-500">{c.label}</div>
            <div className="text-base font-semibold text-slate-900 mt-1.5">
              {c.value}
            </div>
          </Link>
        ))}
      </div>
    </WorkspaceShell>
  );
}
