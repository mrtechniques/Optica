'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { SupplierForm } from '@/components/suppliers/supplier-form';
import { FormAlert } from '@/components/ui/form-fields';
import { suppliersApi } from '@/lib/procurement-api';

function EditSupplierContent() {
  const params = useParams<{ supplierId: string }>();
  const supplierId = params.supplierId;
  const router = useRouter();

  const { data: supplier, isLoading, error } = useQuery({
    queryKey: ['suppliers', 'detail', supplierId],
    queryFn: () => suppliersApi.get(supplierId),
    enabled: Boolean(supplierId),
  });

  return (
    <WorkspaceShell
      title={supplier ? `Edit ${supplier.supplierName}` : 'Edit Supplier'}
      subtitle="Update supplier profile, GSTIN/PAN, payment terms, and credit limit."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Suppliers', href: '/organization/suppliers' },
        {
          label: supplier?.supplierCode ?? 'Detail',
          href: `/organization/suppliers/${supplierId}`,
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
          Loading supplier...
        </div>
      ) : supplier ? (
        <SupplierForm
          mode="edit"
          initialSupplier={supplier}
          cancelHref={`/organization/suppliers/${supplier.id}`}
          onSuccess={(id) => router.push(`/organization/suppliers/${id}`)}
        />
      ) : null}
    </WorkspaceShell>
  );
}

export default function EditSupplierPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading editor...
        </div>
      }
    >
      <EditSupplierContent />
    </Suspense>
  );
}
