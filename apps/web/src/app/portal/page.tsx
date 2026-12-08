'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface PortalDashboardData {
  organization: { id: string; name: string; legalName: string };
  customer: {
    id: string;
    customerNumber: string;
    displayName: string;
    profileCompletionPercent: number;
  };
  summary: {
    upcomingAppointmentsCount: number;
    activeOrdersCount: number;
    latestPrescriptionDate: string | null;
    latestPrescriptionNumber: string | null;
    outstandingBalance: string;
    unreadNotificationsCount: number;
  };
  recentInvoices: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    totalAmount: string;
    issuedAt: string;
  }>;
}

export default function PortalDashboardPage() {
  const [data, setData] = useState<PortalDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<PortalDashboardData>('/portal/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load dashboard',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell
      title={data ? `Welcome, ${data.customer.displayName}` : 'Customer Dashboard'}
      subtitle={
        data
          ? `${data.organization.name} · Customer #${data.customer.customerNumber} · Profile ${data.customer.profileCompletionPercent}% complete`
          : 'Your optical care & order overview'
      }
      actions={
        <Link
          href="/portal/appointments/new"
          className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
        >
          Book Appointment
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!data ? (
        <div className="text-sm text-slate-500">Loading your dashboard...</div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/portal/appointments"
              className="rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div className="text-xs text-slate-500">Upcoming Appointments</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.summary.upcomingAppointmentsCount}
              </div>
            </Link>
            <Link
              href="/portal/orders"
              className="rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div className="text-xs text-slate-500">Active Spectacle Orders</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {data.summary.activeOrdersCount}
              </div>
            </Link>
            <Link
              href="/portal/prescriptions"
              className="rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div className="text-xs text-slate-500">Latest Prescription</div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {data.summary.latestPrescriptionNumber ?? 'None recorded'}
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {data.summary.latestPrescriptionDate
                  ? new Date(
                      data.summary.latestPrescriptionDate,
                    ).toLocaleDateString()
                  : 'Book an eye test'}
              </div>
            </Link>
            <Link
              href="/portal/invoices"
              className="rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div className="text-xs text-slate-500">Outstanding Balance</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                ₹{data.summary.outstandingBalance}
              </div>
            </Link>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Invoices
              </h2>
              <Link
                href="/portal/invoices"
                className="text-xs font-medium text-sky-600 hover:underline"
              >
                View all invoices
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recentInvoices.length === 0 ? (
                <div className="p-4 text-xs text-slate-500">
                  No invoices issued yet.
                </div>
              ) : (
                data.recentInvoices.map((inv) => (
                  <Link
                    key={inv.id}
                    href={`/portal/invoices/${inv.id}`}
                    className="flex items-center justify-between px-4 py-3 text-xs hover:bg-slate-50"
                  >
                    <span className="font-mono font-semibold">
                      {inv.invoiceNumber}
                    </span>
                    <span className="text-slate-600">
                      ₹{inv.totalAmount} · {inv.status}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
