import { CONTEXT_HEADERS } from '@optica/shared';
import {
  ApiClientError,
  apiRequest,
  getStoredBranchId,
  getStoredOrganizationId,
} from './api-client';
import { webEnv } from './env';

export interface CustomerTagItem {
  id: string;
  name: string;
  slug: string;
  color: string | null;
  description?: string | null;
  _count?: { assignments: number };
}

export interface CustomerListItem {
  id: string;
  organizationId: string;
  customerNumber: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  primaryPhone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  category: 'REGULAR' | 'WALK_IN' | 'CORPORATE' | 'FAMILY' | 'VIP';
  customCategoryLabel: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'MERGED';
  source: string | null;
  careOfName: string | null;
  primaryAccountHolderId: string | null;
  primaryAccountHolder: {
    id: string;
    customerNumber: string;
    displayName: string;
  } | null;
  accountRole: 'PRIMARY_ACCOUNT_HOLDER' | 'FAMILY_MEMBER' | 'INDEPENDENT';
  familyMemberCount: number;
  linkedFamilySummary: Array<{
    id: string;
    customerNumber: string;
    displayName: string;
    relationshipType: string;
  }>;
  createdBranch: { id: string; code: string; name: string } | null;
  lastInteractionAt: string | null;
  createdAt: string;
  updatedAt: string;
  tags: CustomerTagItem[];
}

export interface PaginatedCustomersResponse {
  items: CustomerListItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CustomerAddressItem {
  id: string;
  addressType: 'HOME' | 'OFFICE' | 'OTHER';
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  country: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerContactItem {
  id: string;
  contactType: 'PHONE' | 'EMAIL' | 'WHATSAPP';
  label: string | null;
  value: string;
  isPrimary: boolean;
  createdAt: string;
}

export interface CustomerNoteItem {
  id: string;
  content: string;
  isInternal: boolean;
  createdAt: string;
  branch: { id: string; code: string; name: string } | null;
  author: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
}

export interface CustomerInteractionItem {
  id: string;
  eventType: string;
  title: string;
  summary: string | null;
  referenceType: string | null;
  referenceId: string | null;
  occurredAt: string;
  branch: { id: string; code: string; name: string } | null;
  actor: { id: string; firstName: string; lastName: string } | null;
}

export interface CustomerConsentItem {
  smsTransactional: boolean;
  emailTransactional: boolean;
  whatsappTransactional: boolean;
  smsMarketing: boolean;
  emailMarketing: boolean;
  whatsappMarketing: boolean;
  marketingConsentStatus: 'NOT_GIVEN' | 'OPTED_IN' | 'OPTED_OUT' | string;
  consentTimestamp: string | null;
  consentSource: string | null;
}

export interface CustomerConsentHistoryItem {
  id: string;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
  consentSource: string | null;
  reason: string | null;
  changedAt: string;
  branch: { id: string; code: string; name: string } | null;
  actor: { id: string; firstName: string; lastName: string } | null;
}

export interface FamilyMemberSummary {
  id: string;
  customerNumber: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  primaryPhone: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY' | null;
  dateOfBirth: string | null;
  category: string;
  status: string;
  careOfName: string | null;
  primaryAccountHolderId?: string | null;
}

export interface CustomerFamilyRelationshipItem {
  relationshipId: string;
  direction: 'OUTGOING' | 'INCOMING';
  relationshipType: string;
  displayRelationship: string;
  relationshipDescription: string | null;
  isPrimaryContact: boolean;
  isAuthorizedRepresentative: boolean;
  member: FamilyMemberSummary;
}

export interface CustomerFamilyOverviewResponse {
  customerId: string;
  customerNumber: string;
  displayName: string;
  accountRole: 'PRIMARY_ACCOUNT_HOLDER' | 'FAMILY_MEMBER' | 'INDEPENDENT';
  careOfName: string | null;
  primaryAccountHolder: {
    id: string;
    customerNumber: string;
    displayName: string;
    primaryPhone: string | null;
    category: string;
    status: string;
  } | null;
  accountDependents: FamilyMemberSummary[];
  relationships: CustomerFamilyRelationshipItem[];
}

export interface CustomerDetailResponse {
  id: string;
  organizationId: string;
  customerNumber: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  primaryPhone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  alternativeEmail: string | null;
  dateOfBirth: string | null;
  gender: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY' | null;
  category: 'REGULAR' | 'WALK_IN' | 'CORPORATE' | 'FAMILY' | 'VIP';
  customCategoryLabel: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'MERGED';
  source: string | null;
  careOfName: string | null;
  primaryAccountHolderId: string | null;
  accountRole: 'PRIMARY_ACCOUNT_HOLDER' | 'FAMILY_MEMBER' | 'INDEPENDENT';
  primaryAccountHolder: {
    id: string;
    customerNumber: string;
    displayName: string;
    primaryPhone: string | null;
    category: string;
    status: string;
  } | null;
  accountDependents: FamilyMemberSummary[];
  familyMembers: CustomerFamilyRelationshipItem[];
  createdAt: string;
  updatedAt: string;
  lastInteractionAt: string | null;
  deactivatedAt: string | null;
  mergedAt: string | null;
  mergedIntoCustomer: {
    id: string;
    customerNumber: string;
    displayName: string;
  } | null;
  createdBranch: { id: string; code: string; name: string } | null;
  createdBy: { id: string; firstName: string; lastName: string; email: string } | null;
  updatedBy: { id: string; firstName: string; lastName: string; email: string } | null;
  contacts: CustomerContactItem[];
  addresses: CustomerAddressItem[];
  tags: Array<CustomerTagItem & { assignmentId: string; assignedAt: string }>;
  consent: CustomerConsentItem | null;
  consentHistory: CustomerConsentHistoryItem[];
  interactions: CustomerInteractionItem[];
  notes: CustomerNoteItem[];
  canViewNotes: boolean;
  relatedRecords: {
    linkedModulesAvailable: string[];
    note: string;
  };
}

export interface DuplicateMatchItem {
  id: string;
  customerNumber: string;
  firstName: string;
  lastName: string | null;
  displayName: string;
  primaryPhone: string | null;
  secondaryPhone: string | null;
  email: string | null;
  category: string;
  status: string;
  createdAt: string;
  matchReasons: string[];
  hasExactContactMatch: boolean;
}

export interface DuplicateCheckResponse {
  hasDuplicates: boolean;
  hasExactContactMatch: boolean;
  matches: DuplicateMatchItem[];
}

export interface ImportPreviewResponse {
  jobId: string;
  fileName: string;
  status: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  errorRows: number;
  importedRows?: number;
  skippedRows?: number;
  previewRows?: Array<{
    rowNumber: number;
    raw: Record<string, string>;
    status: 'VALID' | 'DUPLICATE' | 'ERROR';
    errors: string[];
    duplicateMatches: Array<{
      id?: string;
      customerNumber?: string;
      displayName: string;
      reasons: string[];
    }>;
  }>;
  errorReport?: Array<{
    rowNumber: number;
    status: string;
    errors: string[];
    duplicateMatches: Array<{ displayName: string; reasons: string[] }>;
  }>;
  summary?: Record<string, unknown>;
}

function buildSearchParams(params: Record<string, string | number | undefined>) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== '') {
      sp.set(key, String(val));
    }
  });
  return sp.toString();
}

export const customersApi = {
  listCustomers: (params: Record<string, string | number | undefined>) => {
    const qs = buildSearchParams(params);
    return apiRequest<PaginatedCustomersResponse>(
      `/customers${qs ? `?${qs}` : ''}`,
    );
  },

  getCustomer: (customerId: string) =>
    apiRequest<CustomerDetailResponse>(`/customers/${customerId}`),

  checkDuplicates: (payload: {
    firstName?: string;
    lastName?: string;
    primaryPhone?: string;
    secondaryPhone?: string;
    email?: string;
    alternativeEmail?: string;
    excludeCustomerId?: string;
  }) =>
    apiRequest<DuplicateCheckResponse>('/customers/check-duplicates', {
      method: 'POST',
      body: payload,
    }),

  createCustomer: (payload: Record<string, unknown>) =>
    apiRequest<CustomerDetailResponse>('/customers', {
      method: 'POST',
      body: payload,
    }),

  updateCustomer: (customerId: string, payload: Record<string, unknown>) =>
    apiRequest<CustomerDetailResponse>(`/customers/${customerId}`, {
      method: 'PATCH',
      body: payload,
    }),

  updateStatus: (
    customerId: string,
    payload: { status: 'ACTIVE' | 'INACTIVE'; reason?: string },
  ) =>
    apiRequest<CustomerDetailResponse>(`/customers/${customerId}/status`, {
      method: 'PATCH',
      body: payload,
    }),

  addAddress: (customerId: string, payload: Record<string, unknown>) =>
    apiRequest<CustomerAddressItem>(`/customers/${customerId}/addresses`, {
      method: 'POST',
      body: payload,
    }),

  updateAddress: (
    customerId: string,
    addressId: string,
    payload: Record<string, unknown>,
  ) =>
    apiRequest<CustomerAddressItem>(
      `/customers/${customerId}/addresses/${addressId}`,
      {
        method: 'PATCH',
        body: payload,
      },
    ),

  deleteAddress: (customerId: string, addressId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/customers/${customerId}/addresses/${addressId}`,
      { method: 'DELETE' },
    ),

  addContact: (
    customerId: string,
    payload: {
      contactType: 'PHONE' | 'EMAIL' | 'WHATSAPP';
      label?: string;
      value: string;
      isPrimary?: boolean;
    },
  ) =>
    apiRequest<CustomerContactItem>(`/customers/${customerId}/contacts`, {
      method: 'POST',
      body: payload,
    }),

  deleteContact: (customerId: string, contactId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/customers/${customerId}/contacts/${contactId}`,
      { method: 'DELETE' },
    ),

  listActivity: (
    customerId: string,
    params: { branchId?: string; page?: number; limit?: number } = {},
  ) => {
    const qs = buildSearchParams(params);
    return apiRequest<{
      items: CustomerInteractionItem[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/customers/${customerId}/activity${qs ? `?${qs}` : ''}`);
  },

  recordInteraction: (
    customerId: string,
    payload: {
      eventType?: string;
      title: string;
      summary?: string;
      branchId?: string;
    },
  ) =>
    apiRequest<CustomerInteractionItem>(
      `/customers/${customerId}/interactions`,
      {
        method: 'POST',
        body: payload,
      },
    ),

  addNote: (
    customerId: string,
    payload: { content: string; isInternal?: boolean },
  ) =>
    apiRequest<CustomerNoteItem>(`/customers/${customerId}/notes`, {
      method: 'POST',
      body: payload,
    }),

  listTags: () => apiRequest<CustomerTagItem[]>('/customers/tags'),

  createTag: (payload: {
    name: string;
    color?: string;
    description?: string;
  }) =>
    apiRequest<CustomerTagItem>('/customers/tags', {
      method: 'POST',
      body: payload,
    }),

  assignTag: (
    customerId: string,
    payload: { tagId?: string; name?: string; color?: string },
  ) =>
    apiRequest(`/customers/${customerId}/tags`, {
      method: 'POST',
      body: payload,
    }),

  removeTag: (customerId: string, tagId: string) =>
    apiRequest(`/customers/${customerId}/tags/${tagId}`, {
      method: 'DELETE',
    }),

  updateConsents: (customerId: string, payload: Record<string, unknown>) =>
    apiRequest<CustomerConsentItem>(`/customers/${customerId}/consents`, {
      method: 'PATCH',
      body: payload,
    }),

  previewMerge: (survivingCustomerId: string, sourceCustomerId: string) =>
    apiRequest<{
      surviving: CustomerDetailResponse;
      source: CustomerDetailResponse;
      conflicts: Array<{
        field: string;
        survivingValue: unknown;
        sourceValue: unknown;
      }>;
    }>(
      `/customers/${survivingCustomerId}/merge-preview?sourceCustomerId=${encodeURIComponent(
        sourceCustomerId,
      )}`,
    ),

  mergeCustomers: (
    survivingCustomerId: string,
    payload: {
      sourceCustomerId: string;
      retainedFields?: Record<string, unknown>;
      confirm: boolean;
      reason?: string;
    },
  ) =>
    apiRequest(`/customers/${survivingCustomerId}/merge`, {
      method: 'POST',
      body: payload,
    }),

  getFamily: (customerId: string) =>
    apiRequest<CustomerFamilyOverviewResponse>(
      `/customers/${customerId}/family`,
    ),

  linkFamilyMember: (
    customerId: string,
    payload: {
      relatedCustomerId: string;
      relationshipType: string;
      relationshipDescription?: string;
      isPrimaryContact?: boolean;
      isAuthorizedRepresentative?: boolean;
      linkAsPrimaryAccountDependent?: boolean;
    },
  ) =>
    apiRequest(`/customers/${customerId}/family/link`, {
      method: 'POST',
      body: payload,
    }),

  registerFamilyMember: (
    customerId: string,
    payload: Record<string, unknown>,
  ) =>
    apiRequest<{ member: FamilyMemberSummary }>(`/customers/${customerId}/family/register`, {
      method: 'POST',
      body: payload,
    }),

  updatePrimaryAccountHolder: (
    customerId: string,
    payload: {
      primaryAccountHolderId: string | null;
      careOfName?: string | null;
      reason?: string;
    },
  ) =>
    apiRequest(`/customers/${customerId}/primary-account-holder`, {
      method: 'PATCH',
      body: payload,
    }),

  removeFamilyRelationship: (customerId: string, relationshipId: string) =>
    apiRequest<{ removed: boolean }>(
      `/customers/${customerId}/family/${relationshipId}`,
      { method: 'DELETE' },
    ),

  previewImport: (payload: {
    fileName?: string;
    csvContent: string;
    columnMapping?: Record<string, string>;
  }) =>
    apiRequest<ImportPreviewResponse>('/customers/import', {
      method: 'POST',
      body: payload,
    }),

  confirmImport: (
    jobId: string,
    payload: { skipDuplicates?: boolean; defaultSource?: string },
  ) =>
    apiRequest<ImportPreviewResponse>(`/customers/import/${jobId}/confirm`, {
      method: 'POST',
      body: payload,
    }),

  exportCsv: async (
    params: Record<string, string | number | undefined>,
  ): Promise<{ fileName: string; blob: Blob }> => {
    const qs = buildSearchParams(params);
    const headers = new Headers();
    const orgId = getStoredOrganizationId();
    const branchId = getStoredBranchId();
    if (orgId) headers.set(CONTEXT_HEADERS.ORGANIZATION_ID, orgId);
    if (branchId) headers.set(CONTEXT_HEADERS.BRANCH_ID, branchId);

    const response = await fetch(
      `${webEnv.apiUrl}/customers/export${qs ? `?${qs}` : ''}`,
      {
        method: 'GET',
        headers,
        credentials: 'include',
      },
    );

    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        'EXPORT_FAILED',
        'Failed to export customers CSV',
      );
    }

    const disposition = response.headers.get('Content-Disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/i);
    const fileName = match?.[1] ?? 'optica-customers.csv';
    const blob = await response.blob();
    return { fileName, blob };
  },
};
