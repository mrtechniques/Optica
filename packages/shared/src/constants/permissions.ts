export const OPTICA_PERMISSIONS = {
  // Organizations & Branches
  ORGANIZATION_READ: 'organization.read',
  ORGANIZATION_UPDATE: 'organization.update',
  BRANCHES_READ: 'branches.read',
  BRANCHES_CREATE: 'branches.create',
  BRANCHES_UPDATE: 'branches.update',
  BRANCHES_SWITCH: 'branches.switch',

  // Users, Roles & Permissions
  USERS_READ: 'users.read',
  USERS_INVITE: 'users.invite',
  USERS_UPDATE: 'users.update',
  ROLES_READ: 'roles.read',
  ROLES_MANAGE: 'roles.manage',

  // Subscriptions & Modules
  SUBSCRIPTIONS_READ: 'subscriptions.read',
  SUBSCRIPTIONS_MANAGE: 'subscriptions.manage',
  MODULES_MANAGE: 'modules.manage',

  // Audit
  AUDIT_READ: 'audit.read',

  // Domain baselines (used by upcoming modules)
  DASHBOARD_VIEW: 'dashboard.view',
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_WRITE: 'customers.write',
  CATALOG_READ: 'catalog.read',
  CATALOG_WRITE: 'catalog.write',
  INVENTORY_READ: 'inventory.read',
  INVENTORY_WRITE: 'inventory.write',
  INVENTORY_TRANSFER: 'inventory.transfer',
  SALES_READ: 'sales.read',
  SALES_WRITE: 'sales.write',
  CLINIC_READ: 'clinic.read',
  CLINIC_WRITE: 'clinic.write',
  ORDERS_READ: 'orders.read',
  ORDERS_WRITE: 'orders.write',
  PURCHASES_READ: 'purchases.read',
  PURCHASES_WRITE: 'purchases.write',
  ACCOUNTING_READ: 'accounting.read',
  ACCOUNTING_POST: 'accounting.post',
  HR_READ: 'hr.read',
  HR_WRITE: 'hr.write',
  REPORTS_READ: 'reports.read',
  REPORTS_CONSOLIDATED: 'reports.consolidated',
} as const;

export type OpticaPermission =
  (typeof OPTICA_PERMISSIONS)[keyof typeof OPTICA_PERMISSIONS];

export const ALL_OPTICA_PERMISSIONS: readonly OpticaPermission[] =
  Object.values(OPTICA_PERMISSIONS);

export const DEFAULT_ROLE_TEMPLATES = {
  OWNER: {
    code: 'OWNER',
    name: 'Owner',
    description: 'Full organization-wide and cross-branch control',
    permissions: ALL_OPTICA_PERMISSIONS,
  },
  MANAGER: {
    code: 'MANAGER',
    name: 'Branch Manager',
    description: 'Operational management for assigned branches',
    permissions: [
      OPTICA_PERMISSIONS.ORGANIZATION_READ,
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.USERS_READ,
      OPTICA_PERMISSIONS.USERS_INVITE,
      OPTICA_PERMISSIONS.DASHBOARD_VIEW,
      OPTICA_PERMISSIONS.CUSTOMERS_READ,
      OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
      OPTICA_PERMISSIONS.CATALOG_READ,
      OPTICA_PERMISSIONS.INVENTORY_READ,
      OPTICA_PERMISSIONS.INVENTORY_WRITE,
      OPTICA_PERMISSIONS.INVENTORY_TRANSFER,
      OPTICA_PERMISSIONS.SALES_READ,
      OPTICA_PERMISSIONS.SALES_WRITE,
      OPTICA_PERMISSIONS.CLINIC_READ,
      OPTICA_PERMISSIONS.ORDERS_READ,
      OPTICA_PERMISSIONS.ORDERS_WRITE,
      OPTICA_PERMISSIONS.REPORTS_READ,
    ],
  },
  STAFF: {
    code: 'STAFF',
    name: 'Staff',
    description: 'Front-desk, billing, and assigned branch operations',
    permissions: [
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.DASHBOARD_VIEW,
      OPTICA_PERMISSIONS.CUSTOMERS_READ,
      OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
      OPTICA_PERMISSIONS.CATALOG_READ,
      OPTICA_PERMISSIONS.INVENTORY_READ,
      OPTICA_PERMISSIONS.SALES_READ,
      OPTICA_PERMISSIONS.SALES_WRITE,
      OPTICA_PERMISSIONS.ORDERS_READ,
    ],
  },
} as const;
