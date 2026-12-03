'use client';

import { useRouter } from 'next/navigation';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { PurchaseOrderForm } from '@/components/procurement/purchase-order-form';

export default function NewPurchaseOrderPage() {
  const router = useRouter();

  return (
    <WorkspaceShell
      title="New Purchase Order"
      subtitle="Create a branch purchase requisition using supplier SKU mappings, pricing, taxes, and packaging units."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        {
          label: 'Purchase Orders',
          href: '/organization/procurement/purchase-orders',
        },
        { label: 'New' },
      ]}
    >
      <PurchaseOrderForm
        mode="create"
        cancelHref="/organization/procurement/purchase-orders"
        onSuccess={(id) =>
          router.push(`/organization/procurement/purchase-orders/${id}`)
        }
      />
    </WorkspaceShell>
  );
}
