'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { PurchaseOrderForm } from '@/components/procurement/purchase-order-form';
import { FormAlert } from '@/components/ui/form-fields';
import { procurementApi } from '@/lib/procurement-api';

function EditPurchaseOrderContent() {
  const params = useParams<{ purchaseOrderId: string }>();
  const purchaseOrderId = params.purchaseOrderId;
  const router = useRouter();

  const { data: po, isLoading, error } = useQuery({
    queryKey: ['procurement', 'po', purchaseOrderId],
    queryFn: () => procurementApi.getPurchaseOrder(purchaseOrderId),
    enabled: Boolean(purchaseOrderId),
  });

  return (
    <WorkspaceShell
      title={po ? `Edit ${po.purchaseOrderNumber}` : 'Edit Purchase Order'}
      subtitle="Modify draft quantities, pricing, taxes, and delivery terms prior to approval submission."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        {
          label: 'Purchase Orders',
          href: '/organization/procurement/purchase-orders',
        },
        {
          label: po?.purchaseOrderNumber ?? 'Detail',
          href: `/organization/procurement/purchase-orders/${purchaseOrderId}`,
        },
        { label: 'Edit' },
      ]}
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}
      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading purchase order...
        </div>
      ) : po ? (
        <PurchaseOrderForm
          mode="edit"
          initialOrder={po}
          cancelHref={`/organization/procurement/purchase-orders/${po.id}`}
          onSuccess={(id) =>
            router.push(`/organization/procurement/purchase-orders/${id}`)
          }
        />
      ) : null}
    </WorkspaceShell>
  );
}

export default function EditPurchaseOrderPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading editor...
        </div>
      }
    >
      <EditPurchaseOrderContent />
    </Suspense>
  );
}
