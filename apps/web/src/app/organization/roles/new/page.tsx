'use client';

import { RoleFormInput } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { RoleEditorForm } from '@/components/roles/role-editor-form';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { rbacApi } from '@/lib/rbac-api';

export default function NewRolePage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const catalogueQuery = useQuery({
    queryKey: ['permission-catalogue'],
    queryFn: rbacApi.getPermissionCatalogue,
  });

  const createMutation = useMutation({
    mutationFn: (values: RoleFormInput) => rbacApi.createRole(values),
    onSuccess: async (role) => {
      await queryClient.invalidateQueries({ queryKey: ['organization-roles'] });
      router.push(`/organization/roles/${role.id}`);
    },
  });

  const errorMessage =
    createMutation.error instanceof ApiClientError
      ? createMutation.error.message
      : createMutation.error
        ? 'Failed to create role.'
        : null;

  return (
    <WorkspaceShell
      title="Create Custom Role"
      subtitle="Define role scope and select granular permissions by module"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Roles', href: '/organization/roles' },
        { label: 'New Role' },
      ]}
    >
      {catalogueQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : catalogueQuery.error || !catalogueQuery.data ? (
        <FormAlert
          variant="error"
          message="Unable to load permission catalogue."
        />
      ) : (
        <RoleEditorForm
          catalogue={catalogueQuery.data}
          submitLabel="Create role"
          isSubmitting={createMutation.isPending}
          errorMessage={errorMessage}
          onSubmit={(values) => createMutation.mutate(values)}
          onCancel={() => router.push('/organization/roles')}
        />
      )}
    </WorkspaceShell>
  );
}
