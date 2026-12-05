'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  SelectHTMLAttributes,
} from 'react';

const LINKS = [
  { href: '/organization/notifications', label: 'Dashboard', exact: true },
  { href: '/organization/notifications/inbox', label: 'Inbox' },
  { href: '/organization/notifications/history', label: 'History' },
  { href: '/organization/notifications/templates', label: 'Templates' },
  { href: '/organization/notifications/scheduled', label: 'Scheduled' },
  { href: '/organization/notifications/delivery-logs', label: 'Delivery Logs' },
  { href: '/organization/notifications/providers', label: 'Providers' },
  { href: '/organization/notifications/preferences', label: 'Preferences' },
  { href: '/organization/notifications/automation', label: 'Automation' },
];

export function NotificationsNav() {
  const pathname = usePathname();
  return (
    <div className="mb-5 flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
      {LINKS.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              active
                ? 'bg-[#0f2942] text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center rounded-lg font-medium transition disabled:opacity-50 disabled:pointer-events-none';
  const variants =
    variant === 'outline'
      ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
      : 'bg-[#0f2942] text-white hover:bg-[#163a5c]';
  const sizes = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs';
  return (
    <button className={`${base} ${variants} ${sizes} ${className}`} {...props} />
  );
}

export function Input({
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f2942] focus:outline-none ${className}`}
      {...props}
    />
  );
}

export function Select({
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[#0f2942] focus:outline-none ${className}`}
      {...props}
    />
  );
}

