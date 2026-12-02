import { OPTICA_MODULE_KEYS, OpticaModuleKey } from './platform';

export const OPTICA_PERMISSIONS = {
  // Organizations & Branches
  ORGANIZATION_READ: 'organization.read',
  ORGANIZATION_UPDATE: 'organization.update',
  BRANCHES_READ: 'branches.read',
  BRANCHES_CREATE: 'branches.create',
  BRANCHES_UPDATE: 'branches.update',
  BRANCHES_SWITCH: 'branches.switch',

  // Users / Employees
  USERS_READ: 'users.read',
  USERS_INVITE: 'users.invite',
  USERS_UPDATE: 'users.update',
  USERS_SUSPEND: 'users.suspend',
  USERS_DEACTIVATE: 'users.deactivate',
  USERS_ASSIGN_ROLES: 'users.assign_roles',
  USERS_ASSIGN_BRANCHES: 'users.assign_branches',

  // Roles & Permissions
  ROLES_READ: 'roles.read',
  ROLES_CREATE: 'roles.create',
  ROLES_UPDATE: 'roles.update',
  ROLES_DELETE: 'roles.delete',
  ROLES_ASSIGN_PERMISSIONS: 'roles.assign_permissions',
  ROLES_MANAGE: 'roles.manage',

  // Subscriptions & Modules
  SUBSCRIPTIONS_READ: 'subscriptions.read',
  SUBSCRIPTIONS_MANAGE: 'subscriptions.manage',
  MODULES_MANAGE: 'modules.manage',

  // Audit
  AUDIT_READ: 'audit.read',

  // Dashboard
  DASHBOARD_VIEW: 'dashboard.view',

  // Customers
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_WRITE: 'customers.write',
  CUSTOMERS_DELETE: 'customers.delete',
  CUSTOMERS_EXPORT: 'customers.export',

  // Catalog
  CATALOG_READ: 'catalog.read',
  CATALOG_WRITE: 'catalog.write',
  CATALOG_DELETE: 'catalog.delete',

  // Inventory
  INVENTORY_READ: 'inventory.read',
  INVENTORY_WRITE: 'inventory.write',
  INVENTORY_ADJUST: 'inventory.adjust',
  INVENTORY_TRANSFER: 'inventory.transfer',

  // Sales & Billing
  SALES_READ: 'sales.read',
  SALES_WRITE: 'sales.write',
  SALES_DISCOUNT: 'sales.discount',
  SALES_CANCEL: 'sales.cancel',
  SALES_REFUND: 'sales.refund',

  // Clinic & Prescriptions
  CLINIC_READ: 'clinic.read',
  CLINIC_WRITE: 'clinic.write',
  CLINIC_PRESCRIBE: 'clinic.prescribe',

  // Orders & Lab
  ORDERS_READ: 'orders.read',
  ORDERS_WRITE: 'orders.write',
  ORDERS_COMPLETE: 'orders.complete',

  // Purchases & Suppliers
  PURCHASES_READ: 'purchases.read',
  PURCHASES_WRITE: 'purchases.write',
  PURCHASES_APPROVE: 'purchases.approve',

  // Accounting & Finance
  ACCOUNTING_READ: 'accounting.read',
  ACCOUNTING_POST: 'accounting.post',
  ACCOUNTING_APPROVE: 'accounting.approve',
  ACCOUNTING_EXPORT: 'accounting.export',

  // HR & Payroll
  HR_READ: 'hr.read',
  HR_WRITE: 'hr.write',
  HR_APPROVE: 'hr.approve',

  // Reports
  REPORTS_READ: 'reports.read',
  REPORTS_CONSOLIDATED: 'reports.consolidated',
  REPORTS_EXPORT: 'reports.export',
} as const;

export type OpticaPermission =
  (typeof OPTICA_PERMISSIONS)[keyof typeof OPTICA_PERMISSIONS];

export const ALL_OPTICA_PERMISSIONS: readonly OpticaPermission[] =
  Object.values(OPTICA_PERMISSIONS);

export type PermissionAction =
  | 'view'
  | 'create'
  | 'update'
  | 'delete'
  | 'approve'
  | 'cancel'
  | 'export'
  | 'assign'
  | 'manage';

export type PermissionScope = 'organization' | 'branch';

export interface PermissionDefinition {
  key: OpticaPermission;
  moduleKey: OpticaModuleKey;
  moduleLabel: string;
  resource: string;
  action: PermissionAction;
  scope: PermissionScope;
  label: string;
  description: string;
}

export const PERMISSION_CATALOGUE: readonly PermissionDefinition[] = [
  // Organization
  {
    key: OPTICA_PERMISSIONS.ORGANIZATION_READ,
    moduleKey: OPTICA_MODULE_KEYS.ORGANIZATIONS,
    moduleLabel: 'Organization Management',
    resource: 'organization',
    action: 'view',
    scope: 'organization',
    label: 'View organization profile',
    description: 'View organization profile, settings, and subscription overview',
  },
  {
    key: OPTICA_PERMISSIONS.ORGANIZATION_UPDATE,
    moduleKey: OPTICA_MODULE_KEYS.ORGANIZATIONS,
    moduleLabel: 'Organization Management',
    resource: 'organization',
    action: 'update',
    scope: 'organization',
    label: 'Update organization settings',
    description: 'Edit organization profile, GST/tax details, and defaults',
  },

  // Branches
  {
    key: OPTICA_PERMISSIONS.BRANCHES_READ,
    moduleKey: OPTICA_MODULE_KEYS.BRANCHES,
    moduleLabel: 'Branch Management',
    resource: 'branches',
    action: 'view',
    scope: 'branch',
    label: 'View branches',
    description: 'View authorized branches and branch details',
  },
  {
    key: OPTICA_PERMISSIONS.BRANCHES_CREATE,
    moduleKey: OPTICA_MODULE_KEYS.BRANCHES,
    moduleLabel: 'Branch Management',
    resource: 'branches',
    action: 'create',
    scope: 'organization',
    label: 'Create branches',
    description: 'Create new organization branches subject to subscription limits',
  },
  {
    key: OPTICA_PERMISSIONS.BRANCHES_UPDATE,
    moduleKey: OPTICA_MODULE_KEYS.BRANCHES,
    moduleLabel: 'Branch Management',
    resource: 'branches',
    action: 'update',
    scope: 'branch',
    label: 'Manage branches',
    description: 'Edit branch details, status, and branch managers',
  },
  {
    key: OPTICA_PERMISSIONS.BRANCHES_SWITCH,
    moduleKey: OPTICA_MODULE_KEYS.BRANCHES,
    moduleLabel: 'Branch Management',
    resource: 'branches',
    action: 'assign',
    scope: 'branch',
    label: 'Switch active branch',
    description: 'Switch workspace context across authorized branches',
  },

  // Employee / User Management
  {
    key: OPTICA_PERMISSIONS.USERS_READ,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'view',
    scope: 'organization',
    label: 'View employees',
    description: 'View employee profiles, memberships, and branch allocations',
  },
  {
    key: OPTICA_PERMISSIONS.USERS_INVITE,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'create',
    scope: 'organization',
    label: 'Invite employees',
    description: 'Send invitations to join the organization and branches',
  },
  {
    key: OPTICA_PERMISSIONS.USERS_UPDATE,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'update',
    scope: 'organization',
    label: 'Edit employees',
    description: 'Update employee details and branch assignments',
  },
  {
    key: OPTICA_PERMISSIONS.USERS_SUSPEND,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'manage',
    scope: 'organization',
    label: 'Suspend & reactivate employees',
    description: 'Suspend or reactivate employee organization access',
  },
  {
    key: OPTICA_PERMISSIONS.USERS_DEACTIVATE,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'delete',
    scope: 'organization',
    label: 'Deactivate employee membership',
    description: 'Deactivate an employee membership while preserving audit records',
  },
  {
    key: OPTICA_PERMISSIONS.USERS_ASSIGN_ROLES,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'assign',
    scope: 'branch',
    label: 'Assign employee roles',
    description: 'Assign or remove organization-wide and branch-specific roles',
  },
  {
    key: OPTICA_PERMISSIONS.USERS_ASSIGN_BRANCHES,
    moduleKey: OPTICA_MODULE_KEYS.USERS,
    moduleLabel: 'Employee Management',
    resource: 'users',
    action: 'assign',
    scope: 'organization',
    label: 'Assign employee branches',
    description: 'Grant or remove employee access across branches',
  },

  // Roles & Permissions
  {
    key: OPTICA_PERMISSIONS.ROLES_READ,
    moduleKey: OPTICA_MODULE_KEYS.ROLES,
    moduleLabel: 'Roles & Permissions',
    resource: 'roles',
    action: 'view',
    scope: 'organization',
    label: 'View roles & permissions',
    description: 'View custom and system roles and permission assignments',
  },
  {
    key: OPTICA_PERMISSIONS.ROLES_CREATE,
    moduleKey: OPTICA_MODULE_KEYS.ROLES,
    moduleLabel: 'Roles & Permissions',
    resource: 'roles',
    action: 'create',
    scope: 'organization',
    label: 'Create custom roles',
    description: 'Create and duplicate custom organization or branch roles',
  },
  {
    key: OPTICA_PERMISSIONS.ROLES_UPDATE,
    moduleKey: OPTICA_MODULE_KEYS.ROLES,
    moduleLabel: 'Roles & Permissions',
    resource: 'roles',
    action: 'update',
    scope: 'organization',
    label: 'Edit custom roles',
    description: 'Edit role details and activate/deactivate custom roles',
  },
  {
    key: OPTICA_PERMISSIONS.ROLES_DELETE,
    moduleKey: OPTICA_MODULE_KEYS.ROLES,
    moduleLabel: 'Roles & Permissions',
    resource: 'roles',
    action: 'delete',
    scope: 'organization',
    label: 'Delete unused roles',
    description: 'Delete custom roles that have no active assignments',
  },
  {
    key: OPTICA_PERMISSIONS.ROLES_ASSIGN_PERMISSIONS,
    moduleKey: OPTICA_MODULE_KEYS.PERMISSIONS,
    moduleLabel: 'Roles & Permissions',
    resource: 'permissions',
    action: 'assign',
    scope: 'organization',
    label: 'Configure role permissions',
    description: 'Add or remove granular permissions within delegation scope',
  },
  {
    key: OPTICA_PERMISSIONS.ROLES_MANAGE,
    moduleKey: OPTICA_MODULE_KEYS.ROLES,
    moduleLabel: 'Roles & Permissions',
    resource: 'roles',
    action: 'manage',
    scope: 'organization',
    label: 'Full role management',
    description: 'Full administrative control over organization roles',
  },

  // Subscriptions & Audit
  {
    key: OPTICA_PERMISSIONS.SUBSCRIPTIONS_READ,
    moduleKey: OPTICA_MODULE_KEYS.SUBSCRIPTIONS,
    moduleLabel: 'Subscriptions & Modules',
    resource: 'subscriptions',
    action: 'view',
    scope: 'organization',
    label: 'View subscription & quotas',
    description: 'View active plan, billing cycle, and branch limits',
  },
  {
    key: OPTICA_PERMISSIONS.SUBSCRIPTIONS_MANAGE,
    moduleKey: OPTICA_MODULE_KEYS.SUBSCRIPTIONS,
    moduleLabel: 'Subscriptions & Modules',
    resource: 'subscriptions',
    action: 'manage',
    scope: 'organization',
    label: 'Manage subscription',
    description: 'Upgrade or manage organization subscription plan',
  },
  {
    key: OPTICA_PERMISSIONS.MODULES_MANAGE,
    moduleKey: OPTICA_MODULE_KEYS.SUBSCRIPTIONS,
    moduleLabel: 'Subscriptions & Modules',
    resource: 'modules',
    action: 'manage',
    scope: 'organization',
    label: 'Manage module activation',
    description: 'Enable or disable permitted SaaS modules for the organization',
  },
  {
    key: OPTICA_PERMISSIONS.AUDIT_READ,
    moduleKey: OPTICA_MODULE_KEYS.AUDIT,
    moduleLabel: 'Audit & Security',
    resource: 'audit',
    action: 'view',
    scope: 'organization',
    label: 'View audit logs',
    description: 'View security, role change, and operational audit trail',
  },

  // Dashboard
  {
    key: OPTICA_PERMISSIONS.DASHBOARD_VIEW,
    moduleKey: OPTICA_MODULE_KEYS.DASHBOARD,
    moduleLabel: 'Dashboard',
    resource: 'dashboard',
    action: 'view',
    scope: 'branch',
    label: 'View dashboard',
    description: 'Access role- and branch-appropriate dashboard widgets',
  },

  // Customers
  {
    key: OPTICA_PERMISSIONS.CUSTOMERS_READ,
    moduleKey: OPTICA_MODULE_KEYS.CUSTOMERS,
    moduleLabel: 'Customer Management',
    resource: 'customers',
    action: 'view',
    scope: 'organization',
    label: 'View customers',
    description: 'View customer profiles, history, and balances',
  },
  {
    key: OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.CUSTOMERS,
    moduleLabel: 'Customer Management',
    resource: 'customers',
    action: 'update',
    scope: 'organization',
    label: 'Create & edit customers',
    description: 'Create and update customer records and notes',
  },
  {
    key: OPTICA_PERMISSIONS.CUSTOMERS_DELETE,
    moduleKey: OPTICA_MODULE_KEYS.CUSTOMERS,
    moduleLabel: 'Customer Management',
    resource: 'customers',
    action: 'delete',
    scope: 'organization',
    label: 'Archive customers',
    description: 'Soft-delete eligible customer records',
  },
  {
    key: OPTICA_PERMISSIONS.CUSTOMERS_EXPORT,
    moduleKey: OPTICA_MODULE_KEYS.CUSTOMERS,
    moduleLabel: 'Customer Management',
    resource: 'customers',
    action: 'export',
    scope: 'organization',
    label: 'Export customer data',
    description: 'Export customer lists and contact reports',
  },

  // Catalog
  {
    key: OPTICA_PERMISSIONS.CATALOG_READ,
    moduleKey: OPTICA_MODULE_KEYS.CATALOG,
    moduleLabel: 'Product Catalog',
    resource: 'catalog',
    action: 'view',
    scope: 'organization',
    label: 'View product catalog',
    description: 'View frames, lenses, contact lenses, and services',
  },
  {
    key: OPTICA_PERMISSIONS.CATALOG_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.CATALOG,
    moduleLabel: 'Product Catalog',
    resource: 'catalog',
    action: 'update',
    scope: 'organization',
    label: 'Create & update products',
    description: 'Manage SKUs, variants, pricing, and GST classification',
  },
  {
    key: OPTICA_PERMISSIONS.CATALOG_DELETE,
    moduleKey: OPTICA_MODULE_KEYS.CATALOG,
    moduleLabel: 'Product Catalog',
    resource: 'catalog',
    action: 'delete',
    scope: 'organization',
    label: 'Deactivate catalog items',
    description: 'Archive or remove unused catalog items',
  },

  // Inventory
  {
    key: OPTICA_PERMISSIONS.INVENTORY_READ,
    moduleKey: OPTICA_MODULE_KEYS.INVENTORY,
    moduleLabel: 'Inventory',
    resource: 'inventory',
    action: 'view',
    scope: 'branch',
    label: 'View branch inventory',
    description: 'View stock levels, batches, and valuation',
  },
  {
    key: OPTICA_PERMISSIONS.INVENTORY_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.INVENTORY,
    moduleLabel: 'Inventory',
    resource: 'inventory',
    action: 'update',
    scope: 'branch',
    label: 'Receive & update stock',
    description: 'Record stock inward and branch inventory updates',
  },
  {
    key: OPTICA_PERMISSIONS.INVENTORY_ADJUST,
    moduleKey: OPTICA_MODULE_KEYS.INVENTORY,
    moduleLabel: 'Inventory',
    resource: 'inventory',
    action: 'manage',
    scope: 'branch',
    label: 'Adjust stock & audits',
    description: 'Perform stock adjustments and physical inventory audits',
  },
  {
    key: OPTICA_PERMISSIONS.INVENTORY_TRANSFER,
    moduleKey: OPTICA_MODULE_KEYS.INVENTORY,
    moduleLabel: 'Inventory',
    resource: 'inventory',
    action: 'assign',
    scope: 'branch',
    label: 'Transfer stock between branches',
    description: 'Create and receive inter-branch stock transfers',
  },

  // Sales & Billing
  {
    key: OPTICA_PERMISSIONS.SALES_READ,
    moduleKey: OPTICA_MODULE_KEYS.SALES,
    moduleLabel: 'Sales & Billing',
    resource: 'sales',
    action: 'view',
    scope: 'branch',
    label: 'View bills & sales',
    description: 'View invoices, receipts, and daily POS closings',
  },
  {
    key: OPTICA_PERMISSIONS.SALES_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.SALES,
    moduleLabel: 'Sales & Billing',
    resource: 'sales',
    action: 'create',
    scope: 'branch',
    label: 'Create & edit bills',
    description: 'Create POS invoices and record customer payments',
  },
  {
    key: OPTICA_PERMISSIONS.SALES_DISCOUNT,
    moduleKey: OPTICA_MODULE_KEYS.SALES,
    moduleLabel: 'Sales & Billing',
    resource: 'sales',
    action: 'approve',
    scope: 'branch',
    label: 'Apply bill discounts',
    description: 'Apply discretionary discounts during billing',
  },
  {
    key: OPTICA_PERMISSIONS.SALES_CANCEL,
    moduleKey: OPTICA_MODULE_KEYS.SALES,
    moduleLabel: 'Sales & Billing',
    resource: 'sales',
    action: 'cancel',
    scope: 'branch',
    label: 'Cancel bills',
    description: 'Cancel eligible draft or active sales bills',
  },
  {
    key: OPTICA_PERMISSIONS.SALES_REFUND,
    moduleKey: OPTICA_MODULE_KEYS.SALES,
    moduleLabel: 'Sales & Billing',
    resource: 'sales',
    action: 'manage',
    scope: 'branch',
    label: 'Process returns & refunds',
    description: 'Issue sales returns and credit refunds',
  },

  // Clinic
  {
    key: OPTICA_PERMISSIONS.CLINIC_READ,
    moduleKey: OPTICA_MODULE_KEYS.CLINIC,
    moduleLabel: 'Clinic & Prescriptions',
    resource: 'clinic',
    action: 'view',
    scope: 'branch',
    label: 'View clinical records',
    description: 'View eye exams, appointments, and prescriptions',
  },
  {
    key: OPTICA_PERMISSIONS.CLINIC_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.CLINIC,
    moduleLabel: 'Clinic & Prescriptions',
    resource: 'clinic',
    action: 'create',
    scope: 'branch',
    label: 'Manage appointments & exams',
    description: 'Create appointments and record preliminary measurements',
  },
  {
    key: OPTICA_PERMISSIONS.CLINIC_PRESCRIBE,
    moduleKey: OPTICA_MODULE_KEYS.CLINIC,
    moduleLabel: 'Clinic & Prescriptions',
    resource: 'clinic',
    action: 'update',
    scope: 'branch',
    label: 'Create & update prescriptions',
    description: 'Record refraction and sign optical prescriptions',
  },

  // Orders & Lab
  {
    key: OPTICA_PERMISSIONS.ORDERS_READ,
    moduleKey: OPTICA_MODULE_KEYS.ORDERS,
    moduleLabel: 'Orders & Laboratories',
    resource: 'orders',
    action: 'view',
    scope: 'branch',
    label: 'View spectacle & lab orders',
    description: 'Track spectacle orders and laboratory job status',
  },
  {
    key: OPTICA_PERMISSIONS.ORDERS_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.ORDERS,
    moduleLabel: 'Orders & Laboratories',
    resource: 'orders',
    action: 'create',
    scope: 'branch',
    label: 'Create & update lab orders',
    description: 'Create lens/frame jobs and dispatch to laboratories',
  },
  {
    key: OPTICA_PERMISSIONS.ORDERS_COMPLETE,
    moduleKey: OPTICA_MODULE_KEYS.ORDERS,
    moduleLabel: 'Orders & Laboratories',
    resource: 'orders',
    action: 'approve',
    scope: 'branch',
    label: 'QC & deliver orders',
    description: 'Perform quality checks and mark orders delivered',
  },

  // Purchases
  {
    key: OPTICA_PERMISSIONS.PURCHASES_READ,
    moduleKey: OPTICA_MODULE_KEYS.PURCHASES,
    moduleLabel: 'Purchases & Suppliers',
    resource: 'purchases',
    action: 'view',
    scope: 'branch',
    label: 'View purchases & suppliers',
    description: 'View supplier profiles, POs, and purchase bills',
  },
  {
    key: OPTICA_PERMISSIONS.PURCHASES_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.PURCHASES,
    moduleLabel: 'Purchases & Suppliers',
    resource: 'purchases',
    action: 'create',
    scope: 'branch',
    label: 'Create POs & GRNs',
    description: 'Create purchase orders, goods receipts, and bills',
  },
  {
    key: OPTICA_PERMISSIONS.PURCHASES_APPROVE,
    moduleKey: OPTICA_MODULE_KEYS.PURCHASES,
    moduleLabel: 'Purchases & Suppliers',
    resource: 'purchases',
    action: 'approve',
    scope: 'organization',
    label: 'Approve purchases & payments',
    description: 'Approve purchase invoices and supplier payouts',
  },

  // Accounting
  {
    key: OPTICA_PERMISSIONS.ACCOUNTING_READ,
    moduleKey: OPTICA_MODULE_KEYS.ACCOUNTING,
    moduleLabel: 'Accounting & Finance',
    resource: 'accounting',
    action: 'view',
    scope: 'organization',
    label: 'View accounts & financial reports',
    description: 'View ledgers, trial balance, P&L, and balance sheet',
  },
  {
    key: OPTICA_PERMISSIONS.ACCOUNTING_POST,
    moduleKey: OPTICA_MODULE_KEYS.ACCOUNTING,
    moduleLabel: 'Accounting & Finance',
    resource: 'accounting',
    action: 'create',
    scope: 'organization',
    label: 'Create & edit draft vouchers',
    description: 'Create payment, receipt, contra, and journal vouchers',
  },
  {
    key: OPTICA_PERMISSIONS.ACCOUNTING_APPROVE,
    moduleKey: OPTICA_MODULE_KEYS.ACCOUNTING,
    moduleLabel: 'Accounting & Finance',
    resource: 'accounting',
    action: 'approve',
    scope: 'organization',
    label: 'Approve & post vouchers',
    description: 'Approve vouchers and manage accounting period locks',
  },
  {
    key: OPTICA_PERMISSIONS.ACCOUNTING_EXPORT,
    moduleKey: OPTICA_MODULE_KEYS.ACCOUNTING,
    moduleLabel: 'Accounting & Finance',
    resource: 'accounting',
    action: 'export',
    scope: 'organization',
    label: 'Export accounting & GST returns',
    description: 'Export ledger statements and GST return summaries',
  },

  // HR
  {
    key: OPTICA_PERMISSIONS.HR_READ,
    moduleKey: OPTICA_MODULE_KEYS.HR,
    moduleLabel: 'HR & Payroll',
    resource: 'hr',
    action: 'view',
    scope: 'branch',
    label: 'View attendance & staff HR',
    description: 'View staff attendance, leave, and salary profiles',
  },
  {
    key: OPTICA_PERMISSIONS.HR_WRITE,
    moduleKey: OPTICA_MODULE_KEYS.HR,
    moduleLabel: 'HR & Payroll',
    resource: 'hr',
    action: 'update',
    scope: 'organization',
    label: 'Manage attendance & payroll',
    description: 'Manage salary structures and payroll runs',
  },
  {
    key: OPTICA_PERMISSIONS.HR_APPROVE,
    moduleKey: OPTICA_MODULE_KEYS.HR,
    moduleLabel: 'HR & Payroll',
    resource: 'hr',
    action: 'approve',
    scope: 'organization',
    label: 'Approve leaves & payroll',
    description: 'Approve leave requests and finalize payroll payouts',
  },

  // Reports
  {
    key: OPTICA_PERMISSIONS.REPORTS_READ,
    moduleKey: OPTICA_MODULE_KEYS.REPORTS,
    moduleLabel: 'Reports & Analytics',
    resource: 'reports',
    action: 'view',
    scope: 'branch',
    label: 'View branch reports',
    description: 'View operational reports for authorized branches',
  },
  {
    key: OPTICA_PERMISSIONS.REPORTS_CONSOLIDATED,
    moduleKey: OPTICA_MODULE_KEYS.REPORTS,
    moduleLabel: 'Reports & Analytics',
    resource: 'reports',
    action: 'view',
    scope: 'organization',
    label: 'View consolidated org reports',
    description: 'Compare performance and totals across all branches',
  },
  {
    key: OPTICA_PERMISSIONS.REPORTS_EXPORT,
    moduleKey: OPTICA_MODULE_KEYS.REPORTS,
    moduleLabel: 'Reports & Analytics',
    resource: 'reports',
    action: 'export',
    scope: 'branch',
    label: 'Export reports',
    description: 'Export operational and compliance reports',
  },
] as const;

export const VALID_PERMISSION_KEYS = new Set<string>(ALL_OPTICA_PERMISSIONS);

export const PERMISSION_MODULE_MAP: Record<string, OpticaModuleKey> =
  Object.fromEntries(
    PERMISSION_CATALOGUE.map((item) => [item.key, item.moduleKey]),
  );

export const DEFAULT_ROLE_TEMPLATES = {
  OWNER: {
    code: 'OWNER',
    name: 'Owner',
    description: 'Full organization-wide and cross-branch control',
    scope: 'ORGANIZATION' as const,
    permissions: ALL_OPTICA_PERMISSIONS,
  },
  MANAGER: {
    code: 'MANAGER',
    name: 'Branch Manager',
    description: 'Operational management for assigned branches',
    scope: 'ORGANIZATION' as const,
    permissions: [
      OPTICA_PERMISSIONS.ORGANIZATION_READ,
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.USERS_READ,
      OPTICA_PERMISSIONS.USERS_INVITE,
      OPTICA_PERMISSIONS.ROLES_READ,
      OPTICA_PERMISSIONS.DASHBOARD_VIEW,
      OPTICA_PERMISSIONS.CUSTOMERS_READ,
      OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
      OPTICA_PERMISSIONS.CATALOG_READ,
      OPTICA_PERMISSIONS.INVENTORY_READ,
      OPTICA_PERMISSIONS.INVENTORY_WRITE,
      OPTICA_PERMISSIONS.INVENTORY_TRANSFER,
      OPTICA_PERMISSIONS.SALES_READ,
      OPTICA_PERMISSIONS.SALES_WRITE,
      OPTICA_PERMISSIONS.SALES_DISCOUNT,
      OPTICA_PERMISSIONS.CLINIC_READ,
      OPTICA_PERMISSIONS.ORDERS_READ,
      OPTICA_PERMISSIONS.ORDERS_WRITE,
      OPTICA_PERMISSIONS.ORDERS_COMPLETE,
      OPTICA_PERMISSIONS.REPORTS_READ,
    ],
  },
  STAFF: {
    code: 'STAFF',
    name: 'Staff',
    description: 'Basic employee category; combine with custom job roles',
    scope: 'ORGANIZATION' as const,
    permissions: [
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.DASHBOARD_VIEW,
    ],
  },
} as const;

export const RECOMMENDED_ROLE_TEMPLATES = [
  {
    code: 'CASHIER',
    name: 'Cashier',
    description: 'POS billing, customer lookup, and payment collection',
    scope: 'BRANCH' as const,
    permissions: [
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.DASHBOARD_VIEW,
      OPTICA_PERMISSIONS.CUSTOMERS_READ,
      OPTICA_PERMISSIONS.CATALOG_READ,
      OPTICA_PERMISSIONS.SALES_READ,
      OPTICA_PERMISSIONS.SALES_WRITE,
    ],
  },
  {
    code: 'RECEPTIONIST',
    name: 'Receptionist',
    description: 'Front-desk customer onboarding, appointments, and orders',
    scope: 'BRANCH' as const,
    permissions: [
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.DASHBOARD_VIEW,
      OPTICA_PERMISSIONS.CUSTOMERS_READ,
      OPTICA_PERMISSIONS.CUSTOMERS_WRITE,
      OPTICA_PERMISSIONS.CLINIC_READ,
      OPTICA_PERMISSIONS.CLINIC_WRITE,
      OPTICA_PERMISSIONS.ORDERS_READ,
    ],
  },
  {
    code: 'OPTOMETRIST',
    name: 'Optometrist',
    description: 'Clinical eye examinations, refraction, and prescriptions',
    scope: 'BRANCH' as const,
    permissions: [
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.CUSTOMERS_READ,
      OPTICA_PERMISSIONS.CLINIC_READ,
      OPTICA_PERMISSIONS.CLINIC_WRITE,
      OPTICA_PERMISSIONS.CLINIC_PRESCRIBE,
      OPTICA_PERMISSIONS.ORDERS_READ,
    ],
  },
  {
    code: 'INVENTORY_MANAGER',
    name: 'Inventory Manager',
    description: 'Stock inward, adjustments, and inter-branch stock transfers',
    scope: 'BRANCH' as const,
    permissions: [
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.BRANCHES_SWITCH,
      OPTICA_PERMISSIONS.CATALOG_READ,
      OPTICA_PERMISSIONS.CATALOG_WRITE,
      OPTICA_PERMISSIONS.INVENTORY_READ,
      OPTICA_PERMISSIONS.INVENTORY_WRITE,
      OPTICA_PERMISSIONS.INVENTORY_ADJUST,
      OPTICA_PERMISSIONS.INVENTORY_TRANSFER,
    ],
  },
  {
    key: 'ACCOUNTANT',
    code: 'ACCOUNTANT',
    name: 'Accountant',
    description: 'Vouchers, ledgers, financial statements, and GST compliance',
    scope: 'ORGANIZATION' as const,
    permissions: [
      OPTICA_PERMISSIONS.ORGANIZATION_READ,
      OPTICA_PERMISSIONS.BRANCHES_READ,
      OPTICA_PERMISSIONS.SALES_READ,
      OPTICA_PERMISSIONS.PURCHASES_READ,
      OPTICA_PERMISSIONS.ACCOUNTING_READ,
      OPTICA_PERMISSIONS.ACCOUNTING_POST,
      OPTICA_PERMISSIONS.ACCOUNTING_APPROVE,
      OPTICA_PERMISSIONS.ACCOUNTING_EXPORT,
      OPTICA_PERMISSIONS.REPORTS_READ,
      OPTICA_PERMISSIONS.REPORTS_CONSOLIDATED,
      OPTICA_PERMISSIONS.REPORTS_EXPORT,
    ],
  },
] as const;
