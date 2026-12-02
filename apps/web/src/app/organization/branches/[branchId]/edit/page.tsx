'use client';

import { BranchFormInput } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { BranchForm } from '@/components/branches/branch-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';

function EditBranchContent() {
  const params = useParams<{ branchId: string }>();
  const branchId = params.branchId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const branchQuery = useQuery({
    queryKey: ['branch-detail', branchId],
    queryFn: () => orgApi.getBranch(branchId),
  });

  const updateMutation = useMutation({
    mutationFn: (values: BranchFormInput) =>
      orgApi.updateBranch(branchId, {
        code: values.code,
        name: values.name,
        branchType: values.branchType,
        contactPerson: values.contactPerson ?? null,
        phone: values.phone ?? null,
        email: values.email ?? null,
        addressLine1: values.addressLine1 ?? null,
        addressLine2: values.addressLine2 ?? null,
        city: values.city ?? null,
        state: values.state ?? null,
        postalCode: values.postalCode ?? null,
        gstin: values.gstin ?? null,
        openingDate: values.openingDate ?? null,
        isHeadquarters: values.isHeadquarters,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['branch-detail', branchId] });
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
      router.push(`/organization/branches/${branchId}`);
    },
  });

  const branch = branchQuery.data;
  const errorMessage =
    updateMutation.error instanceof ApiClientError
      ? updateMutation.error.message
      : updateMutation.error
        ? 'Failed to update branch.'
        : null;

  return (
    <WorkspaceShell
      title={branch ? `Edit ${branch.name}` : 'Edit Branch'}
      subtitle="Update branch details, address, GSTIN, and operational attributes"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Branches', href: '/organization/branches' },
        { label: branch?.code ?? 'Branch', href: `/organization/branches/${branchId}` },
        { label: 'Edit' },
      ]}
    >
      {branchQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : branchQuery.error || !branch ? (
        <FormAlert
          variant="error"
          message={
            branchQuery.error instanceof ApiClientError
              ? branchQuery.error.message
              : 'Branch not found or access denied.'
          }
        />
      ) : (
        <BranchForm
          showManagerPicker={false}
          defaultValues={{
            code: branch.code,
            name: branch.name,
            branchType: branch.branchType,
            contactPerson: branch.contactPerson ?? '',
            phone: branch.phone ?? '',
            email: branch.email ?? '',
            addressLine1: branch.addressLine1 ?? '',
            addressLine2: branch.addressLine2 ?? '',
            city: branch.city ?? '',
            state: branch.state ?? '',
            postalCode: branch.postalCode ?? '',
            gstin: branch.gstin ?? '',
            openingDate: branch.openingDate
              ? branch.openingDate.slice(0, 10)
              : '',
            isHeadquarters: branch.isHeadquarters,
          }}
          submitLabel="Save branch changes"
          isSubmitting={updateMutation.isPending}
          errorMessage={errorMessage}
          onSubmit={(values) => updateMutation.mutate(values)}
          onCancel={() => router.push(`/organization/branches/${branchId}`)}
        />
      )}
    </WorkspaceShell>
  );
}

export default function EditBranchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      }
    >
      <EditBranchContent />
    </Suspense>
  );
}
