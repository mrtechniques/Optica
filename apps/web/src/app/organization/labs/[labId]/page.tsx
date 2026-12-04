'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

function LaboratoryDetailInner() {
  const { labId } = useParams<{ labId: string }>();

  const { data: lab, isLoading, error } = useQuery({
    queryKey: ['laboratories', 'detail', labId],
    queryFn: () => spectacleOrdersApi.getLaboratory(labId),
    enabled: Boolean(labId),
  });

  return (
    <WorkspaceShell
      title={lab ? `${lab.name} (${lab.laboratoryCode})` : 'Laboratory Detail'}
      subtitle="Laboratory profile, turnaround SLA, and recent lab orders."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Laboratories', href: '/organization/labs' },
        { label: lab?.laboratoryCode ?? 'Detail' },
      ]}
    >
      <div className="space-y-6">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Unable to load laboratory'
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          lab && (
            <>
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
                <p className="font-semibold text-slate-900">{lab.name}</p>
                <p className="text-sm text-slate-600">
                  Status: {lab.status} • Turnaround: {lab.standardTurnaroundDays}{' '}
                  days • City: {lab.city ?? '—'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Recent Laboratory Orders
                </h3>
                {lab.laboratoryOrders.map((lo) => (
                  <div
                    key={lo.id}
                    className="flex items-center justify-between rounded border border-slate-100 p-3 text-sm"
                  >
                    <Link
                      href={`/organization/lab-orders/${lo.id}`}
                      className="font-medium text-teal-700 hover:underline"
                    >
                      {lo.labOrderNumber}
                    </Link>
                    <span>{lo.status}</span>
                  </div>
                ))}
                {lab.laboratoryOrders.length === 0 && (
                  <p className="text-sm text-slate-500">No lab orders yet.</p>
                )}
              </div>
            </>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function LaboratoryDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <LaboratoryDetailInner />
    </Suspense>
  );
}
