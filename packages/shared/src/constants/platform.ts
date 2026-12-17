export const API_PREFIX = 'api/v1' as const;
export const DEFAULT_API_PORT = 4000 as const;
export const DEFAULT_WEB_PORT = 3000 as const;

export const CONTEXT_HEADERS = {
  REQUEST_ID: 'x-request-id',
  ORGANIZATION_ID: 'x-organization-id',
  BRANCH_ID: 'x-branch-id',
} as const;

export const OPTICA_MODULE_KEYS = {
  AUTH: 'auth',
  ORGANIZATIONS: 'organizations',
  BRANCHES: 'branches',
  USERS: 'users',
  ROLES: 'roles',
  PERMISSIONS: 'permissions',
  SUBSCRIPTIONS: 'subscriptions',
  AUDIT: 'audit',
  DASHBOARD: 'dashboard',
  CUSTOMERS: 'customers',
  CATALOG: 'catalog',
  INVENTORY: 'inventory',
  SALES: 'sales',
  CLINIC: 'clinic',
  ORDERS: 'orders',
  LABORATORIES: 'laboratories',
  PURCHASES: 'purchases',
  SUPPLIERS: 'suppliers',
  ACCOUNTING: 'accounting',
  HR: 'hr',
  REPORTS: 'reports',
  NOTIFICATIONS: 'notifications',
  MARKETING: 'marketing',
  OPTICAL_TOOLS: 'optical_tools',
  DOCUMENTS: 'documents',
  DATA_MANAGEMENT: 'data_management',
} as const;

export type OpticaModuleKey =
  (typeof OPTICA_MODULE_KEYS)[keyof typeof OPTICA_MODULE_KEYS];
