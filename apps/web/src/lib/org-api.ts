import {
  apiRequest,
  FullClientTenantContext,
  MeResponsePayload,
} from './api-client';

export interface OrganizationDetail {
  id: string;
  code: string | null;
  name: string;
  slug: string;
  legalName: string | null;
  businessType: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  isGstRegistered: boolean;
  gstin: string | null;
  pan: string | null;
  registrationNumber: string | null;
  logoUrl: string | null;
  defaultBranchId: string | null;
  defaultBranch: {
    id: string;
    code: string;
    name: string;
    isActive: boolean;
  } | null;
  countryCode: string;
  currencyCode: string;
  timezone: string;
  financialYearStartMonth: number;
  allowPoSelfApproval?: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationOverviewResponse {
  organization: OrganizationDetail;
  summary: {
    totalBranches: number;
    activeBranches: number;
    inactiveBranches: number;
    totalEmployees: number;
    maxBranches: number | null;
    remainingBranches: number | null;
  };
  subscription: {
    id: string;
    status: string;
    billingCycle: string;
    branchLimitOverride: number | null;
    startsAt: string;
    endsAt: string | null;
    trialEndsAt: string | null;
    plan: {
      id: string;
      code: string;
      name: string;
      maxBranches: number | null;
      maxUsers: number | null;
      includedModules: string[];
      monthlyPrice: string;
      annualPrice: string;
      currencyCode: string;
    };
  } | null;
  enabledModules: string[];
}

export interface BranchItem {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  branchType: 'RETAIL' | 'CLINIC' | 'RETAIL_AND_CLINIC' | 'WAREHOUSE_LAB';
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  gstin: string | null;
  managerId: string | null;
  manager: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  openingDate: string | null;
  isHeadquarters: boolean;
  isActive: boolean;
  isDefault?: boolean;
  employeeCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMemberItem {
  membershipId?: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  userStatus?: string;
  status?: string;
  membershipStatus: string;
  defaultBranchId: string | null;
  isOwner: boolean;
  isPrimaryOwner?: boolean;
  branches: Array<{
    branchId: string;
    code: string;
    name: string;
    isActive: boolean;
    isManager: boolean;
    isDefault: boolean;
  }>;
  roles: Array<{
    id: string;
    code: string;
    name: string;
    branchId: string | null;
  }>;
}

export interface BranchEmployeeItem {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  status: string;
  isManager: boolean;
  isDefault: boolean;
  assignedAt: string;
  roles: Array<{
    id: string;
    code: string;
    name: string;
    branchId: string | null;
  }>;
}

export const orgApi = {
  getMe: () =>
    apiRequest<MeResponsePayload>('/auth/me', {
      organizationId: null,
      branchId: null,
    }),
  getContext: () => apiRequest<FullClientTenantContext>('/auth/context'),
  switchBranch: (branchId: string) =>
    apiRequest<FullClientTenantContext>('/auth/context/switch-branch', {
      method: 'POST',
      body: { branchId },
    }),
  getCurrentOrganization: () =>
    apiRequest<OrganizationOverviewResponse>('/organizations/current'),
  updateCurrentOrganization: (payload: Record<string, unknown>) =>
    apiRequest<OrganizationOverviewResponse>('/organizations/current', {
      method: 'PATCH',
      body: payload,
    }),
  getOrganizationBranches: () =>
    apiRequest<{
      organizationId: string;
      maxBranches: number | null;
      branches: BranchItem[];
    }>('/organizations/current/branches'),
  getOrganizationMembers: () =>
    apiRequest<OrganizationMemberItem[]>('/organizations/current/members'),
  createBranch: (payload: Record<string, unknown>) =>
    apiRequest<BranchItem>('/branches', { method: 'POST', body: payload }),
  getBranch: (branchId: string) =>
    apiRequest<BranchItem>(`/branches/${branchId}`),
  updateBranch: (branchId: string, payload: Record<string, unknown>) =>
    apiRequest<BranchItem>(`/branches/${branchId}`, {
      method: 'PATCH',
      body: payload,
    }),
  updateBranchStatus: (branchId: string, isActive: boolean) =>
    apiRequest<BranchItem>(`/branches/${branchId}/status`, {
      method: 'PATCH',
      body: { isActive },
    }),
  assignBranchManager: (branchId: string, userId: string) =>
    apiRequest<BranchItem>(`/branches/${branchId}/manager`, {
      method: 'POST',
      body: { userId },
    }),
  getBranchEmployees: (branchId: string) =>
    apiRequest<BranchEmployeeItem[]>(`/branches/${branchId}/employees`),
  listEmployees: () => apiRequest<OrganizationMemberItem[]>('/employees'),
  assignEmployeeBranches: (
    userId: string,
    payload: {
      branchIds: string[];
      isManager?: boolean;
      defaultBranchId?: string;
    },
  ) =>
    apiRequest(`/employees/${userId}/branches`, {
      method: 'POST',
      body: payload,
    }),
  removeEmployeeBranch: (userId: string, branchId: string) =>
    apiRequest(`/employees/${userId}/branches/${branchId}`, {
      method: 'DELETE',
    }),
};
