'use client';

import { useRouter } from 'next/navigation';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { SupplierForm } from '@/components/suppliers/supplier-form';

export default function NewSupplierPage() {
  const router = useRouter();

  return (
    <WorkspaceShell
      title="New Supplier"
      subtitle="Register an optical manufacturer, distributor, wholesaler, or importer."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Suppliers', href: '/organization/suppliers' },
        { label: 'New' },
      ]}
    >
      <SupplierForm
        mode="create"
        cancelHref="/organization/suppliers"
        onSuccess={(id) => router.push(`/organization/suppliers/${id}`)}
      />
    </WorkspaceShell>
  );
}
