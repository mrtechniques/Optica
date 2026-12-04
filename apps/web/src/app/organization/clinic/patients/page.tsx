'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function ClinicPatientsPage() {
  const [search, setSearch] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'patients', search],
    queryFn: () =>
      clinicApi.listPatients({ search: search || undefined, limit: 50 }),
  });

  return (
    <WorkspaceShell
      title="Clinic Patients"
      subtitle="Organization-wide clinical patient registry linked to CRM customers."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Patients' },
      ]}
      actions={
        <Link
          href="/organization/clinic/patients/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          Register Patient
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient #, name, or contact..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
        </div>

        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Failed to load patients'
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
                  <th className="px-4 py-3">Patient #</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Linked CRM Customer</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/clinic/patients/${p.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {p.patientNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {p.preferredName ??
                        `${p.firstName} ${p.lastName ?? ''}`.trim()}
                    </td>
                    <td className="px-4 py-3">{p.primaryContact ?? '—'}</td>
                    <td className="px-4 py-3">
                      {p.customer
                        ? `${p.customer.displayName} (${p.customer.customerNumber})`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">{p.status}</td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No patients registered yet.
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
