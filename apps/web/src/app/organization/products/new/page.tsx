'use client';

import { useRouter } from 'next/navigation';
import { ProductForm } from '@/components/catalog/product-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

export default function NewProductPage() {
  const router = useRouter();

  return (
    <WorkspaceShell
      title="New Optical Product"
      subtitle="Create a multi-variant optical frame, ophthalmic lens, contact lens, or accessory in the organization catalogue."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products', href: '/organization/products' },
        { label: 'New Product' },
      ]}
    >
      <ProductForm
        mode="create"
        cancelHref="/organization/products"
        onSuccess={(productId) =>
          router.push(`/organization/products/${productId}`)
        }
      />
    </WorkspaceShell>
  );
}
