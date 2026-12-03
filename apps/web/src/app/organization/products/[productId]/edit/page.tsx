'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { ProductForm } from '@/components/catalog/product-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { catalogApi } from '@/lib/catalog-inventory-api';

function EditProductContent() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;
  const router = useRouter();

  const { data: product, isLoading, error } = useQuery({
    queryKey: ['catalog', 'product', productId],
    queryFn: () => catalogApi.getProduct(productId),
    enabled: Boolean(productId),
  });

  return (
    <WorkspaceShell
      title={product ? `Edit ${product.name}` : 'Edit Product'}
      subtitle="Update optical specifications, tax classification, GST/HSN metadata, and warranty details."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products', href: '/organization/products' },
        {
          label: product?.productCode ?? 'Detail',
          href: `/organization/products/${productId}`,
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
          Loading product...
        </div>
      ) : product ? (
        <ProductForm
          mode="edit"
          initialProduct={product}
          cancelHref={`/organization/products/${product.id}`}
          onSuccess={(id) => router.push(`/organization/products/${id}`)}
        />
      ) : null}
    </WorkspaceShell>
  );
}

export default function EditProductPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading editor...
        </div>
      }
    >
      <EditProductContent />
    </Suspense>
  );
}
