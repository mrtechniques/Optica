'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CreditCard,
  FileSearch,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { PLATFORM_PERMISSIONS } from '@optica/shared';
import {
  getPlatformAccessToken,
  PlatformAdminProfile,
  platformApiRequest,
  setPlatformTokens,
} from '@/lib/platform-api';

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: string;
}> = [
  { href: '/platform/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  {
    href: '/platform/organizations',
    label: 'Organizations',
    icon: Building2,
    permission: PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW,
  },
  {
    href: '/platform/modules',
    label: 'Modules Catalogue',
    icon: Package,
    permission: PLATFORM_PERMISSIONS.MODULES_VIEW,
  },
  { href: '/platform/subscriptions', label: 'Subscriptions & Billing', icon: CreditCard },
  {
    href: '/platform/administrators',
    label: 'Platform Admins',
    icon: Users,
    permission: PLATFORM_PERMISSIONS.ADMINS_VIEW,
  },
  {
    href: '/platform/support-access',
    label: 'Support Access',
    icon: KeyRound,
    permission: PLATFORM_PERMISSIONS.SUPPORT_VIEW,
  },
  {
    href: '/platform/audit-logs',
    label: 'Audit Logs',
    icon: FileSearch,
    permission: PLATFORM_PERMISSIONS.AUDIT_VIEW,
  },
  {
    href: '/platform/system-health',
    label: 'System Health',
    icon: Activity,
    permission: PLATFORM_PERMISSIONS.HEALTH_VIEW,
  },
  {
    href: '/platform/analytics',
    label: 'SaaS Analytics',
    icon: BarChart3,
    permission: PLATFORM_PERMISSIONS.ANALYTICS_VIEW,
  },
  {
    href: '/platform/settings',
    label: 'Platform Settings',
    icon: Settings,
    permission: PLATFORM_PERMISSIONS.SETTINGS_VIEW,
  },
];

export function PlatformShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [admin, setAdmin] = useState<PlatformAdminProfile | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = getPlatformAccessToken();
    if (!token) {
      router.replace('/platform/login');
      return;
    }

    platformApiRequest<PlatformAdminProfile>('/platform/auth/me')
      .then((profile) => {
        setAdmin(profile);
        setChecking(false);
      })
      .catch(() => {
        setPlatformTokens(null, null);
        setChecking(false);
        router.replace('/platform/login');
      });
  }, [router]);

  async function handleLogout() {
    try {
      await platformApiRequest('/platform/auth/logout', { method: 'POST' });
    } catch {
      // ignore errors during logout cleanup
    } finally {
      setPlatformTokens(null, null);
      router.replace('/platform/login');
    }
  }

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">
        <div className="rounded-lg border border-slate-800 bg-slate-900 px-6 py-4 text-sm">
          Verifying Platform Administrator session...
        </div>
      </div>
    );
  }

  if (!admin) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-950 text-slate-100">
        <div className="border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <ShieldAlert className="h-4 w-4" />
            <span>OPTICA SaaS Control</span>
          </div>
          <div className="mt-1 text-base font-bold text-white">
            Platform Admin
          </div>
          <div className="mt-0.5 text-xs text-slate-400">
            Isolated from tenant workspaces
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.filter(
            (item) =>
              !item.permission ||
              admin.role === 'SUPER_ADMIN' ||
              admin.permissions.includes(item.permission),
          ).map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs">
          <div className="font-semibold text-white">{admin.fullName}</div>
          <div className="truncate text-slate-400">{admin.email}</div>
          <div className="mt-1 inline-block rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-amber-300">
            {admin.role}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <header className="border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{title}</h1>
              {subtitle ? (
                <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
              ) : null}
            </div>
            {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
          </div>
        </header>
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}
