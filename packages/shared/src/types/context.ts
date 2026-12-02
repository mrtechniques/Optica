export type OrganizationScopeMode = 'all_branches' | 'assigned_branches';

export interface ResolvedTenantContext {
  userId: string;
  organizationId: string;
  isSuperAdmin: boolean;
  isOwner: boolean;
  scopeMode: OrganizationScopeMode;
  activeBranchId: string | null;
  authorizedBranchIds: string[];
  permissions: string[];
}
