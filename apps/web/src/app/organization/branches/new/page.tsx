'use client';

import { BranchFormInput } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { BranchForm } from '@/components/branches/branch-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';

export default function NewBranchPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const membersQuery = useQuery({
    queryKey: ['organization-members'],
    queryFn: orgApi.getOrganizationMembers,
  });

  const createMutation = useMutation({
    mutationFn: (values: BranchFormInput) => orgApi.createBranch(values),
    onSuccess: async (branch) => {
      await queryClient.invalidateQueries({ queryKey: ['organization-branches'] });
      await queryClient.invalidateQueries({ queryKey: ['organization-current'] });
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
      router.push(`/organization/branches/${branch.id}`);
    },
  });

  const errorMessage =
    createMutation.error instanceof ApiClientError
      ? createMutation.error.message
      : createMutation.error
        ? 'Failed to create branch.'
        : null;

  return (
    <WorkspaceShell
      title="Create New Branch"
      subtitle="Add a new optical retail store, clinic, or lab location to your organization"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Branches', href: '/organization/branches' },
        { label: 'New Branch' },
      ]}
    >
      <BranchForm
        members={membersQuery.data ?? []}
        submitLabel="Create branch"
        isSubmitting={createMutation.isPending}
        errorMessage={errorMessage}
        onSubmit={(values) => createMutation.mutate(values)}
        onCancel={() => router.push('/organization/branches')}
      />
    </WorkspaceShell>
  );
}
