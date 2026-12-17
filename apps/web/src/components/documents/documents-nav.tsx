'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FileText,
  HardDrive,
  Scale,
  Trash2,
} from 'lucide-react';

const NAV_ITEMS = [
  {
    href: '/organization/documents',
    label: 'Overview & Directory',
    icon: FileText,
    exact: true,
  },
  {
    href: '/organization/documents/retention',
    label: 'Retention & Legal Holds',
    icon: Scale,
    exact: false,
  },
  {
    href: '/organization/documents/purge-requests',
    label: 'Deletion & Purge',
    icon: Trash2,
    exact: false,
  },
  {
    href: '/organization/documents/storage',
    label: 'Storage & Operations',
    icon: HardDrive,
    exact: false,
  },
];

export function DocumentsNav() {
  const pathname = usePathname();

  return (
    <div className="mb-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href ||
            (pathname.startsWith('/organization/documents/') &&
              !pathname.startsWith('/organization/documents/retention') &&
              !pathname.startsWith('/organization/documents/purge-requests') &&
              !pathname.startsWith('/organization/documents/storage'))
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
