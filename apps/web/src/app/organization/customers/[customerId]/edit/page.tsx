'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { CustomerForm } from '@/components/customers/customer-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { customersApi } from '@/lib/customers-api';

function EditCustomerContent() {
  const params = useParams<{ customerId: string }>();
  const router = useRouter();
  const customerId = params.customerId;

  const customerQuery = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: () => customersApi.getCustomer(customerId),
    enabled: Boolean(customerId),
  });

  const customer = customerQuery.data;

  return (
    <WorkspaceShell
      title={
        customer ? `Edit ${customer.displayName}` : 'Edit Customer Profile'
      }
      subtitle={customer ? `Customer ${customer.customerNumber}` : undefined}
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Customers', href: '/organization/customers' },
        {
          label: customer?.displayName ?? 'Profile',
          href: `/organization/customers/${customerId}`,
        },
        { label: 'Edit' },
      ]}
    >
      {customerQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
          Loading customer profile...
        </div>
      ) : customerQuery.error || !customer ? (
        <FormAlert
          variant="error"
          message={
            customerQuery.error instanceof ApiClientError
              ? customerQuery.error.message
              : 'Unable to load customer.'
          }
        />
      ) : (
        <CustomerForm
          mode="edit"
          customerId={customer.id}
          cancelHref={`/organization/customers/${customer.id}`}
          defaultValues={{
            firstName: customer.firstName,
            lastName: customer.lastName ?? '',
            displayName: customer.displayName,
            primaryPhone: customer.primaryPhone ?? '',
            secondaryPhone: customer.secondaryPhone ?? '',
            email: customer.email ?? '',
            alternativeEmail: customer.alternativeEmail ?? '',
            dateOfBirth: customer.dateOfBirth
              ? customer.dateOfBirth.slice(0, 10)
              : '',
            gender: customer.gender ?? '',
            category: customer.category,
            customCategoryLabel: customer.customCategoryLabel ?? '',
            source: customer.source ?? 'WALK_IN',
            careOfName: customer.careOfName ?? '',
          }}
          onSuccess={(id) => router.push(`/organization/customers/${id}`)}
        />
      )}
    </WorkspaceShell>
  );
}

export default function EditCustomerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
          Loading editor...
        </div>
      }
    >
      <EditCustomerContent />
    </Suspense>
  );
}
