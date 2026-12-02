import { apiRequest } from './api-client';

export interface PermissionDefItem {
  key: string;
  moduleKey: string;
  moduleLabel: string;
  resource: string;
  action: string;
  scope: 'organization' | 'branch';
  label: string;
  description: string;
}

export interface PermissionCatalogueResponse {
  totalPermissions: number;
  modules: Array<{
    moduleKey: string;
    moduleLabel: string;
    permissions: PermissionDefItem[];
  }>;
  permissions: PermissionDefItem[];
  recommendedTemplates: Array<{
    code: string;
    name: string;
    description: string;
    scope: 'ORGANIZATION' | 'BRANCH';
    permissions: string[];
  }>;
}

export interface RoleListItem {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  description: string | null;
  scope: 'ORGANIZATION' | 'BRANCH';
  isSystem: boolean;
  isActive: boolean;
  createdBy: { id: string; firstName: string; lastName: string } | null;
  createdAt: string;
  updatedAt: string;
  permissions: string[];
  permissionCount: number;
  assignedCount: number;
}

export interface RoleDetailResponse {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  description: string | null;
  scope: 'ORGANIZATION' | 'BRANCH';
  isSystem: boolean;
  isActive: boolean;
  createdBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  createdAt: string;
  updatedAt: string;
  permissions: string[];
  assignments: Array<{
    userRoleId: string;
    userId: string;
    email: string;
    firstName: string;
    lastName: string;
    userStatus: string;
    branch: { id: string; code: string; name: string } | null;
    assignedAt: string;
  }>;
}

export interface UserDirectoryItem {
  membershipId: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  userStatus: string;
  membershipStatus: 'ACTIVE' | 'SUSPENDED' | 'INVITED' | 'REMOVED';
  suspendedAt: string | null;
  suspensionReason: string | null;
  lastLoginAt: string | null;
  defaultBranchId: string | null;
  isOwner: boolean;
  isPrimaryOwner: boolean;
  branches: Array<{
    branchId: string;
    code: string;
    name: string;
    isActive: boolean;
    isManager: boolean;
    isDefault: boolean;
  }>;
  roles: Array<{
    userRoleId: string;
    roleId: string;
    code: string;
    name: string;
    scope: 'ORGANIZATION' | 'BRANCH';
    isActive: boolean;
    branchId: string | null;
    branch: { id: string; code: string; name: string } | null;
  }>;
}

export interface EffectivePermissionsResponse {
  userId: string;
  organizationId: string;
  branchId: string | null;
  membershipStatus: string;
  organizationStatus: string;
  subscriptionStatus: string | null;
  isOwner: boolean;
  isSuperAdmin: boolean;
  authorizedBranchIds: string[];
  enabledModules: string[];
  effectivePermissions: string[];
  roleSources: Array<{
    userRoleId: string;
    roleId: string;
    roleCode: string;
    roleName: string;
    scope: 'ORGANIZATION' | 'BRANCH';
    branchId: string | null;
    branchName: string | null;
    permissions: string[];
  }>;
  blockedByInactiveModule: string[];
}

export interface UserDetailResponse {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    status: string;
    emailVerified: boolean;
    lastLoginAt: string | null;
    createdAt: string;
  };
  membership: {
    id: string;
    status: 'ACTIVE' | 'SUSPENDED' | 'INVITED' | 'REMOVED';
    defaultBranchId: string | null;
    joinedAt: string | null;
    suspendedAt: string | null;
    suspensionReason: string | null;
  };
  isOwner: boolean;
  isPrimaryOwner: boolean;
  branches: Array<{
    branchId: string;
    code: string;
    name: string;
    branchType: string;
    isActive: boolean;
    isHeadquarters: boolean;
    isManager: boolean;
    isDefault: boolean;
  }>;
  roles: Array<{
    userRoleId: string;
    roleId: string;
    code: string;
    name: string;
    scope: 'ORGANIZATION' | 'BRANCH';
    isSystem: boolean;
    isActive: boolean;
    branchId: string | null;
    branch: { id: string; code: string; name: string } | null;
    permissionCount: number;
    assignedAt: string;
  }>;
  effectivePermissions: EffectivePermissionsResponse;
  auditHistory: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    branchId: string | null;
    actorUserId: string | null;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

export const rbacApi = {
  getPermissionCatalogue: () =>
    apiRequest<PermissionCatalogueResponse>('/permissions'),
  listRoles: () => apiRequest<RoleListItem[]>('/roles'),
  getRole: (roleId: string) =>
    apiRequest<RoleDetailResponse>(`/roles/${roleId}`),
  createRole: (payload: {
    code: string;
    name: string;
    description?: string;
    scope: 'ORGANIZATION' | 'BRANCH';
    permissionKeys: string[];
  }) => apiRequest<RoleDetailResponse>('/roles', { method: 'POST', body: payload }),
  updateRole: (
    roleId: string,
    payload: {
      name?: string;
      description?: string | null;
      scope?: 'ORGANIZATION' | 'BRANCH';
      permissionKeys?: string[];
    },
  ) =>
    apiRequest<RoleDetailResponse>(`/roles/${roleId}`, {
      method: 'PATCH',
      body: payload,
    }),
  duplicateRole: (
    roleId: string,
    payload: { code: string; name: string; description?: string },
  ) =>
    apiRequest<RoleDetailResponse>(`/roles/${roleId}/duplicate`, {
      method: 'POST',
      body: payload,
    }),
  updateRoleStatus: (roleId: string, isActive: boolean) =>
    apiRequest<RoleDetailResponse>(`/roles/${roleId}/status`, {
      method: 'PATCH',
      body: { isActive },
    }),
  deleteRole: (roleId: string) =>
    apiRequest<{ deleted: true; id: string }>(`/roles/${roleId}`, {
      method: 'DELETE',
    }),
  listUsers: (params?: {
    search?: string;
    status?: string;
    branchId?: string;
    roleId?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.branchId) qs.set('branchId', params.branchId);
    if (params?.roleId) qs.set('roleId', params.roleId);
    const query = qs.toString();
    return apiRequest<UserDirectoryItem[]>(
      `/users${query ? `?${query}` : ''}`,
    );
  },
  getUser: (userId: string) => apiRequest<UserDetailResponse>(`/users/${userId}`),
  updateUser: (
    userId: string,
    payload: {
      firstName?: string;
      lastName?: string;
      phone?: string | null;
      defaultBranchId?: string | null;
    },
  ) =>
    apiRequest<UserDetailResponse>(`/users/${userId}`, {
      method: 'PATCH',
      body: payload,
    }),
  assignUserRoles: (
    userId: string,
    assignments: Array<{ roleId: string; branchId?: string | null }>,
  ) =>
    apiRequest<UserDetailResponse>(`/users/${userId}/roles`, {
      method: 'POST',
      body: { assignments },
    }),
  removeUserRole: (userId: string, userRoleId: string) =>
    apiRequest<UserDetailResponse>(`/users/${userId}/roles/${userRoleId}`, {
      method: 'DELETE',
    }),
  getEffectivePermissions: (userId: string, branchId?: string) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
    return apiRequest<EffectivePermissionsResponse>(
      `/users/${userId}/effective-permissions${qs}`,
    );
  },
  suspendUser: (userId: string, reason: string) =>
    apiRequest<UserDetailResponse>(`/users/${userId}/suspend`, {
      method: 'POST',
      body: { reason },
    }),
  reactivateUser: (userId: string) =>
    apiRequest<UserDetailResponse>(`/users/${userId}/reactivate`, {
      method: 'POST',
    }),
  deactivateUser: (userId: string) =>
    apiRequest<{ deactivated: true; userId: string }>(
      `/users/${userId}/deactivate`,
      { method: 'POST' },
    ),
  createInvitation: (payload: {
    email: string;
    roleId: string;
    branchIds: string[];
  }) =>
    apiRequest<{
      invitation: { id: string; email: string; status: string };
      token?: string;
    }>('/auth/invitations', { method: 'POST', body: payload }),
};
