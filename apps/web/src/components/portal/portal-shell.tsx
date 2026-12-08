'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CreditCard,
  Eye,
  FileText,
  Glasses,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Settings,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  portalApiRequest,
  PortalOrganizationSummary,
  setPortalSessionState,
} from '@/lib/portal-api';

const PORTAL_NAV = [
  { href: '/portal', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/portal/appointments', label: 'Appointments', icon: Calendar },
  { href: '/portal/prescriptions', label: 'Prescriptions', icon: Eye },
  { href: '/portal/orders', label: 'Spectacle Orders', icon: Glasses },
  { href: '/portal/invoices', label: 'Invoices', icon: FileText },
  { href: '/portal/payments', label: 'Payments', icon: CreditCard },
  { href: '/portal/family', label: 'Family', icon: Users },
  { href: '/portal/notifications', label: 'Notifications', icon: Bell },
  { href: '/portal/support', label: 'Shop Support', icon: LifeBuoy },
  { href: '/portal/profile', label: 'Profile', icon: User },
  { href: '/portal/settings', label: 'Settings', icon: Settings },
];

export function PortalShell({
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
  const [orgs, setOrgs] = useState<PortalOrganizationSummary[]>([]);
  const [ready, setReady] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let active = true;
    portalApiRequest<PortalOrganizationSummary[]>('/portal/organizations')
      .then((list) => {
        if (!active) return;
        setOrgs(list);
        const current = list.find((o) => o.isActiveSelection) ?? list[0];
        if (current) {
          setPortalSessionState(
            undefined as unknown as string | null,
            current.organizationId,
          );
        }
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        router.replace('/portal/login');
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSelectOrg(organizationId: string) {
    try {
      await portalApiRequest('/portal/organizations/select', {
        method: 'POST',
        body: { organizationId },
      });
      setPortalSessionState(undefined as unknown as string | null, organizationId);
      window.location.reload();
    } catch {
      // ignore
    }
  }

  async function handleLogout() {
    try {
      await portalApiRequest('/portal/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      setPortalSessionState(null, null);
      router.replace('/portal/login');
    }
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-4 text-sm shadow-sm">
          Loading your OPTICA Customer Portal...
        </div>
      </div>
    );
  }

  const activeOrg = orgs.find((o) => o.isActiveSelection) ?? orgs[0];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside
        className={`${
          mobileOpen ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden md:flex'
        } w-64 shrink-0 flex-col border-r border-slate-200 bg-white`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-600">
              OPTICA Care
            </div>
            <div className="text-base font-bold text-slate-900">
              Customer Portal
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="md:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {orgs.length > 0 ? (
          <div className="border-b border-slate-200 p-3">
            <label className="mb-1 block text-[11px] font-medium uppercase text-slate-500">
              Optical Shop
            </label>
            <select
              value={activeOrg?.organizationId ?? ''}
              onChange={(e) => handleSelectOrg(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
            >
              {orgs.map((o) => (
                <option key={o.organizationId} value={o.organizationId}>
                  {o.organizationName} ({o.customerNumber})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {PORTAL_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/portal'
                ? pathname === '/portal'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto">
        <header className="border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded border border-slate-300 p-1.5 md:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                  {title}
                </h1>
                {subtitle ? (
                  <p className="text-xs text-slate-500 sm:text-sm">{subtitle}</p>
                ) : null}
              </div>
            </div>
            {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
          </div>
        </header>
        <div className="p-4 sm:p-6">{children}</div>
      </main>
    </div>
  );
}
