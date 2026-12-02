'use client';

import { RoleFormInput } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { RoleEditorForm } from '@/components/roles/role-editor-form';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { rbacApi } from '@/lib/rbac-api';

function EditRoleContent() {
  const params = useParams<{ roleId: string }>();
  const roleId = params.roleId;
  const router = useRouter();
  const queryClient = useQueryClient();

  const roleQuery = useQuery({
    queryKey: ['role-detail', roleId],
    queryFn: () => rbacApi.getRole(roleId),
  });

  const catalogueQuery = useQuery({
    queryKey: ['permission-catalogue'],
    queryFn: rbacApi.getPermissionCatalogue,
  });

  const updateMutation = useMutation({
    mutationFn: (values: RoleFormInput) =>
      rbacApi.updateRole(roleId, {
        name: values.name,
        description: values.description ?? null,
        scope: roleQuery.data?.isSystem ? undefined : values.scope,
        permissionKeys: values.permissionKeys,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['role-detail', roleId] });
      await queryClient.invalidateQueries({ queryKey: ['organization-roles'] });
      router.push(`/organization/roles/${roleId}`);
    },
  });

  const role = roleQuery.data;
  const catalogue = catalogueQuery.data;

  const errorMessage =
    updateMutation.error instanceof ApiClientError
      ? updateMutation.error.message
      : updateMutation.error
        ? 'Failed to update role.'
        : null;

  return (
    <WorkspaceShell
      title={role ? `Edit ${role.name}` : 'Edit Role'}
      subtitle="Modify role metadata and permission assignments"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Roles', href: '/organization/roles' },
        { label: role?.code ?? 'Role', href: `/organization/roles/${roleId}` },
        { label: 'Edit' },
      ]}
    >
      {roleQuery.isLoading || catalogueQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : roleQuery.error || !role || !catalogue ? (
        <FormAlert
          variant="error"
          message={
            roleQuery.error instanceof ApiClientError
              ? roleQuery.error.message
              : 'Unable to load role editor.'
          }
        />
      ) : (
        <RoleEditorForm
          catalogue={catalogue}
          isEditing
          isSystemRole={role.isSystem}
          defaultValues={{
            code: role.code,
            name: role.name,
            description: role.description ?? '',
            scope: role.scope,
            permissionKeys: role.permissions,
          }}
          submitLabel="Save role changes"
          isSubmitting={updateMutation.isPending}
          errorMessage={errorMessage}
          onSubmit={(values) => updateMutation.mutate(values)}
          onCancel={() => router.push(`/organization/roles/${roleId}`)}
        />
      )}
    </WorkspaceShell>
  );
}

export default function EditRolePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      }
    >
      <EditRoleContent />
    </Suspense>
  );
}
