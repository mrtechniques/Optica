'use client';

import { useRouter } from 'next/navigation';
import { CustomerForm } from '@/components/customers/customer-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

export default function NewCustomerPage() {
  const router = useRouter();

  return (
    <WorkspaceShell
      title="Register Customer"
      subtitle="Create a new organization-wide customer record with built-in duplicate detection"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Customers', href: '/organization/customers' },
        { label: 'New Customer' },
      ]}
    >
      <CustomerForm
        mode="create"
        cancelHref="/organization/customers"
        onSuccess={(customerId) =>
          router.push(`/organization/customers/${customerId}`)
        }
      />
    </WorkspaceShell>
  );
}
