'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Boxes,
  Building2,
  ChevronRight,
  Database,
  FileText,
  FlaskConical,
  GitBranch,
  Glasses,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Stethoscope,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FormAlert } from '@/components/ui/form-fields';
import {
  ApiClientError,
  apiRequest,
  clearStoredContext,
  setStoredBranchId,
  setStoredOrganizationId,
} from '@/lib/api-client';
import { notificationsApi } from '@/lib/notifications-api';
import { orgApi } from '@/lib/org-api';

interface WorkspaceShellProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function WorkspaceShell({
  title,
  subtitle,
  breadcrumbs,
  actions,
  children,
}: WorkspaceShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switchFeedback, setSwitchFeedback] = useState<string | null>(null);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: orgApi.getMe,
    retry: false,
  });

  const contextQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
    enabled: Boolean(meQuery.data),
    retry: false,
  });

  const inboxBellQuery = useQuery({
    queryKey: ['notifications', 'inbox', 'bell', contextQuery.data?.organizationId],
    queryFn: () => notificationsApi.getInbox(true),
    enabled: Boolean(contextQuery.data?.organizationId),
    retry: false,
  });

  useEffect(() => {
    const err = meQuery.error ?? contextQuery.error;
    if (err instanceof ApiClientError && err.statusCode === 401) {
      clearStoredContext();
      router.replace('/login');
    }
  }, [meQuery.error, contextQuery.error, router]);

  const switchBranchMutation = useMutation({
    mutationFn: (branchId: string) => orgApi.switchBranch(branchId),
    onSuccess: async (updatedContext) => {
      setStoredOrganizationId(updatedContext.organizationId);
      setStoredBranchId(updatedContext.activeBranchId);
      setSwitchError(null);
      setSwitchFeedback(
        `Switched active branch to ${updatedContext.activeBranchName ?? 'selected branch'}.`,
      );
      await queryClient.invalidateQueries();
    },
    onError: (err) => {
      setSwitchFeedback(null);
      setSwitchError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to switch branch.',
      );
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () =>
      apiRequest('/auth/logout', {
        method: 'POST',
        organizationId: null,
        branchId: null,
      }),
    onSettled: () => {
      clearStoredContext();
      queryClient.clear();
      router.push('/login');
    },
  });

  const handleOrgChange = async (nextOrgId: string) => {
    const org = meQuery.data?.organizations.find((o) => o.id === nextOrgId);
    setStoredOrganizationId(nextOrgId);
    setStoredBranchId(org?.defaultBranchId ?? null);
    setSwitchFeedback(`Switched organization to ${org?.name ?? nextOrgId}.`);
    setSwitchError(null);
    await queryClient.invalidateQueries();
  };

  if (
    meQuery.isLoading ||
    contextQuery.isLoading ||
    (meQuery.error instanceof ApiClientError && meQuery.error.statusCode === 401)
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500">
        <div className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-[#0f2942]" />
          <span>Loading OPTICA workspace...</span>
        </div>
      </div>
    );
  }

  const ctx = contextQuery.data;
  const user = meQuery.data?.user;
  const organizations = meQuery.data?.organizations ?? [];
  const permissions = new Set(ctx?.permissions ?? []);
  const canViewOrg =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ORGANIZATION_READ);
  const canViewBranches =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.BRANCHES_READ);
  const canUpdateOrg =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE);
  const canViewEmployees =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.USERS_READ);
  const canViewRoles =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ROLES_READ);
  const canViewCustomers =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.CUSTOMERS_READ);
  const canViewProducts =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.PRODUCTS_READ);
  const canViewInventory =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_READ);
  const canViewSuppliers =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_VIEW);
  const canViewProcurement =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_VIEW);
  const canViewSales =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.SALES_READ);
  const canUsePos =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.SALES_CHECKOUT) ||
    permissions.has(OPTICA_PERMISSIONS.SALES_CREATE);
  const canViewClinic =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.CLINIC_VIEW_DASHBOARD) ||
    permissions.has(OPTICA_PERMISSIONS.CLINIC_VIEW_APPOINTMENTS) ||
    permissions.has(OPTICA_PERMISSIONS.CLINIC_READ);
  const canViewOrders =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW) ||
    permissions.has(OPTICA_PERMISSIONS.ORDERS_READ);
  const canViewAccounting =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_DASHBOARD) ||
    permissions.has(OPTICA_PERMISSIONS.ACCOUNTING_READ);
  const canViewNotifications =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_INBOX);
  const canViewAnalytics =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD) ||
    permissions.has(OPTICA_PERMISSIONS.REPORTS_READ);
  const canViewDocuments =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.DOCUMENTS_VIEW);
  const canViewDataManagement =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.DATA_MANAGEMENT_VIEW);

  const navItems = [
    ...(canViewOrg
      ? [
          {
            label: 'Organization Overview',
            href: '/organization',
            icon: LayoutDashboard,
            exact: true,
          },
        ]
      : []),
    ...(canViewBranches
      ? [
          {
            label: 'Branches',
            href: '/organization/branches',
            icon: GitBranch,
            exact: false,
          },
        ]
      : []),
    ...(canViewCustomers
      ? [
          {
            label: 'Customers',
            href: '/organization/customers',
            icon: UserCheck,
            exact: false,
          },
        ]
      : []),
    ...(canViewProducts
      ? [
          {
            label: 'Products',
            href: '/organization/products',
            icon: Package,
            exact: false,
          },
        ]
      : []),
    ...(canViewInventory
      ? [
          {
            label: 'Inventory',
            href: '/organization/inventory',
            icon: Boxes,
            exact: false,
          },
        ]
      : []),
    ...(canViewSuppliers
      ? [
          {
            label: 'Suppliers',
            href: '/organization/suppliers',
            icon: Truck,
            exact: false,
          },
        ]
      : []),
    ...(canViewProcurement
      ? [
          {
            label: 'Procurement',
            href: '/organization/procurement',
            icon: ShoppingBag,
            exact: false,
          },
        ]
      : []),
    ...(canUsePos
      ? [
          {
            label: 'POS',
            href: '/organization/pos',
            icon: ShoppingCart,
            exact: false,
          },
        ]
      : []),
    ...(canViewSales
      ? [
          {
            label: 'Sales',
            href: '/organization/sales',
            icon: Receipt,
            exact: false,
          },
        ]
      : []),
    ...(canViewClinic
      ? [
          {
            label: 'Clinic',
            href: '/organization/clinic',
            icon: Stethoscope,
            exact: false,
          },
        ]
      : []),
    ...(canViewOrders
      ? [
          {
            label: 'Spectacle Orders',
            href: '/organization/orders',
            icon: Glasses,
            exact: false,
          },
          {
            label: 'Laboratories',
            href: '/organization/labs',
            icon: FlaskConical,
            exact: false,
          },
        ]
      : []),
    ...(canViewAccounting
      ? [
          {
            label: 'Accounting',
            href: '/organization/accounting',
            icon: Landmark,
            exact: false,
          },
        ]
      : []),
    ...(canViewNotifications
      ? [
          {
            label: 'Notifications',
            href: '/organization/notifications',
            icon: Bell,
            exact: false,
          },
        ]
      : []),
    ...(canViewAnalytics
      ? [
          {
            label: 'Analytics',
            href: '/organization/analytics',
            icon: BarChart3,
            exact: false,
          },
        ]
      : []),
    ...(canViewDocuments
      ? [
          {
            label: 'Documents',
            href: '/organization/documents',
            icon: FileText,
            exact: false,
          },
        ]
      : []),
    ...(canViewDataManagement
      ? [
          {
            label: 'Data Management',
            href: '/organization/data-management',
            icon: Database,
            exact: false,
          },
        ]
      : []),
    ...(canViewEmployees
      ? [
          {
            label: 'Employees',
            href: '/organization/employees',
            icon: Users,
            exact: false,
          },
        ]
      : []),
    ...(canViewRoles
      ? [
          {
            label: 'Roles',
            href: '/organization/roles',
            icon: Shield,
            exact: false,
          },
          {
            label: 'Permissions',
            href: '/organization/permissions',
            icon: KeyRound,
            exact: false,
          },
        ]
      : []),
    ...(canUpdateOrg || canViewOrg
      ? [
          {
            label: 'Organization Settings',
            href: '/organization/settings',
            icon: Settings,
            exact: false,
          },
        ]
      : []),
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <Link href="/organization" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0f2942] text-sm font-semibold text-white">
              O
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-slate-900">
                OPTICA
              </span>
              <p className="text-[11px] text-slate-500">Unified Workspace</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-slate-500 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-[#0f2942] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-4 space-y-3">
        {user ? (
          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate">
              {user.firstName} {user.lastName}
            </p>
            <p className="text-slate-500 truncate">{user.email}</p>
            {ctx ? (
              <span className="mt-1 inline-block rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                {ctx.isOwner
                  ? 'Organization Owner'
                  : ctx.roles.map((r) => r.name).join(', ') || 'Member'}
              </span>
            ) : null}
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => logoutMutation.mutate()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 lg:block">
        {renderSidebarContent()}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-xs">
            {renderSidebarContent()}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" />
              </button>

              {breadcrumbs && breadcrumbs.length > 0 ? (
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  {breadcrumbs.map((crumb, idx) => (
                    <span key={crumb.label} className="flex items-center gap-1.5">
                      {idx > 0 ? <ChevronRight className="h-3 w-3" /> : null}
                      {crumb.href ? (
                        <Link
                          href={crumb.href}
                          className="hover:text-slate-900 font-medium"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="text-slate-800 font-medium">
                          {crumb.label}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {canViewNotifications ? (
                <Link
                  href="/organization/notifications/inbox"
                  aria-label="Notifications inbox"
                  className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100"
                >
                  <Bell className="h-4 w-4 text-[#0f2942]" />
                  {(inboxBellQuery.data?.unreadCount ?? 0) > 0 ? (
                    <span className="ml-1 rounded-full bg-rose-600 px-1.5 py-0.2 text-[10px] font-semibold text-white">
                      {inboxBellQuery.data?.unreadCount}
                    </span>
                  ) : null}
                </Link>
              ) : null}
              {organizations.length > 0 ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <Building2 className="h-3.5 w-3.5 text-[#0f2942]" />
                  <select
                    aria-label="Active organization"
                    value={ctx?.organizationId ?? ''}
                    onChange={(e) => void handleOrgChange(e.target.value)}
                    className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none"
                  >
                    {organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {ctx && ctx.authorizedBranches.length > 0 ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <GitBranch className="h-3.5 w-3.5 text-[#0f2942]" />
                  <select
                    aria-label="Active branch"
                    value={ctx.activeBranchId ?? ''}
                    disabled={switchBranchMutation.isPending}
                    onChange={(e) => {
                      if (e.target.value) {
                        switchBranchMutation.mutate(e.target.value);
                      }
                    }}
                    className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none"
                  >
                    <option value="">All / No branch selected</option>
                    {ctx.authorizedBranches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name} ({branch.code})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 space-y-5">
          {switchFeedback ? (
            <FormAlert variant="success" message={switchFeedback} />
          ) : null}
          {switchError ? (
            <FormAlert variant="error" message={switchError} />
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                {title}
              </h1>
              {subtitle ? (
                <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
              ) : null}
            </div>
            {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}
