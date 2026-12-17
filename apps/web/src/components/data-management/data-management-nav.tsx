'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Database,
  Download,
  History,
  Layers,
  Upload,
} from 'lucide-react';

const NAV_ITEMS = [
  {
    href: '/organization/data-management',
    label: 'Overview',
    icon: Database,
    exact: true,
  },
  {
    href: '/organization/data-management/import',
    label: 'Import Center',
    icon: Upload,
    exact: false,
  },
  {
    href: '/organization/data-management/export',
    label: 'Export Center',
    icon: Download,
    exact: false,
  },
  {
    href: '/organization/data-management/history',
    label: 'Job History',
    icon: History,
    exact: false,
  },
  {
    href: '/organization/data-management/migration',
    label: 'Migration Center',
    icon: Layers,
    exact: false,
  },
];

export function DataManagementNav() {
  const pathname = usePathname();
  return (
    <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
