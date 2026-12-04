'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function PrescriptionsListPage() {
  const [status, setStatus] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'prescriptions', status],
    queryFn: () =>
      clinicApi.listPrescriptions({
        status: status || undefined,
        limit: 50,
      }),
  });

  return (
    <WorkspaceShell
      title="Optical Prescriptions"
      subtitle="In-house issued optical prescriptions and history."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Prescriptions' },
      ]}
      actions={
        <div className="flex gap-2">
          <Link
            href="/organization/clinic/prescriptions/external"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            External Rx
          </Link>
          <Link
            href="/organization/clinic/workspace"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Optometrist Workspace
          </Link>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="ISSUED">Issued</option>
            <option value="SUPERSEDED">Superseded</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Failed to load prescriptions'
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
                  <th className="px-4 py-3">Rx #</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Issued</th>
                  <th className="px-4 py-3">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((rx) => (
                  <tr key={rx.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/clinic/prescriptions/${rx.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {rx.prescriptionNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {rx.patient
                        ? rx.patient.preferredName ??
                          `${rx.patient.firstName} ${rx.patient.lastName ?? ''}`.trim()
                        : '—'}
                    </td>
                    <td className="px-4 py-3">{rx.status}</td>
                    <td className="px-4 py-3">
                      {rx.issuedDate ? rx.issuedDate.slice(0, 10) : 'Draft'}
                    </td>
                    <td className="px-4 py-3">
                      {rx.expiryDate ? rx.expiryDate.slice(0, 10) : '—'}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No prescriptions found.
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
