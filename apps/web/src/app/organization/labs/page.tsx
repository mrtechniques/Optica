'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

export default function LaboratoriesListPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['laboratories', 'list'],
    queryFn: () => spectacleOrdersApi.listLaboratories(),
  });

  return (
    <WorkspaceShell
      title="Optical Laboratories"
      subtitle="Manage outsourced lens grinding, edging, and coating laboratories."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Laboratories' },
      ]}
      actions={
        <div className="flex gap-2">
          <Link
            href="/organization/lab-orders"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Lab Orders
          </Link>
          <Link
            href="/organization/labs/new"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Add Laboratory
          </Link>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Failed to load laboratories'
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
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">City</th>
                  <th className="px-4 py-3">Turnaround</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((lab) => (
                  <tr key={lab.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/organization/labs/${lab.id}`}
                        className="text-teal-700 hover:underline"
                      >
                        {lab.laboratoryCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{lab.name}</td>
                    <td className="px-4 py-3">{lab.city ?? '—'}</td>
                    <td className="px-4 py-3">
                      {lab.standardTurnaroundDays} days
                    </td>
                    <td className="px-4 py-3">{lab.status}</td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No laboratories registered yet.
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
