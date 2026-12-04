'use client';

import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Glasses,
  Loader2,
  PackageCheck,
  Plus,
  Search,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

export default function SpectacleOrdersDashboardPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const { data: dashboard } = useQuery({
    queryKey: ['spectacle-orders', 'dashboard'],
    queryFn: () => spectacleOrdersApi.getDashboard(),
  });

  const { data: listData, isLoading, error } = useQuery({
    queryKey: ['spectacle-orders', 'list', search, status],
    queryFn: () =>
      spectacleOrdersApi.listOrders({
        search: search || undefined,
        status: status || undefined,
        limit: 50,
      }),
  });

  return (
    <WorkspaceShell
      title="Spectacle Orders"
      subtitle="Prescription & non-prescription spectacle orders, lab dispatch, QC, assembly, and delivery."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Spectacle Orders' },
      ]}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/organization/lab-orders"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FlaskConical className="h-4 w-4" />
            Lab Orders
          </Link>
          <Link
            href="/organization/orders/quality-check"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ClipboardCheck className="h-4 w-4" />
            QC Queue
          </Link>
          <Link
            href="/organization/orders/new"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            New Spectacle Order
          </Link>
        </div>
      }
    >
      <div className="space-y-6">
        {dashboard && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase text-slate-500">
                Active Orders
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {dashboard.activeOrders}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase text-slate-500">
                In Laboratory
              </p>
              <p className="mt-1 text-2xl font-bold text-teal-700">
                {dashboard.inLab}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase text-slate-500">
                Pending QC
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-700">
                {dashboard.qualityCheck}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium uppercase text-slate-500">
                Ready for Collection
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {dashboard.readyForCollection}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Link
            href="/organization/orders/quality-check"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-300"
          >
            <ClipboardCheck className="h-5 w-5 text-teal-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Quality Inspection
              </p>
              <p className="text-xs text-slate-500">
                Verify received lab lenses & frames
              </p>
            </div>
          </Link>
          <Link
            href="/organization/orders/assembly"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-300"
          >
            <Wrench className="h-5 w-5 text-teal-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Assembly & Fitting
              </p>
              <p className="text-xs text-slate-500">
                Lens mounting & frame alignment
              </p>
            </div>
          </Link>
          <Link
            href="/organization/orders/delivery"
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-300"
          >
            <PackageCheck className="h-5 w-5 text-teal-600" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Collection & Delivery
              </p>
              <p className="text-xs text-slate-500">
                Customer handover & warranty activation
              </p>
            </div>
          </Link>
        </div>

        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, customer, or patient #..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="FRAME_RESERVED">Frame Reserved</option>
            <option value="SENT_TO_LAB">Sent to Lab</option>
            <option value="RECEIVED_FROM_LAB">Received from Lab</option>
            <option value="ASSEMBLY">Assembly</option>
            <option value="READY_FOR_COLLECTION">Ready for Collection</option>
            <option value="DELIVERED">Delivered</option>
          </select>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Failed to load orders'
            }
          />
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Customer / Wearer</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Order Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(listData?.items ?? []).map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/orders/${ord.id}`}
                        className="inline-flex items-center gap-1.5 text-teal-700 hover:underline"
                      >
                        <Glasses className="h-4 w-4" />
                        {ord.orderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {ord.wearerCustomer?.displayName ??
                        ord.customer?.displayName ??
                        '—'}
                      {ord.patient && (
                        <div className="text-xs text-slate-500">
                          {ord.patient.patientNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">{ord.orderType}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-800">
                        {ord.status === 'DELIVERED' && (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        )}
                        {ord.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {ord.orderDate.slice(0, 10)}
                    </td>
                  </tr>
                ))}
                {(listData?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No spectacle orders found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}
