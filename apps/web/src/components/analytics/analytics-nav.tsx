'use client';

import { ANALYTICS_DATE_PRESETS } from '@optica/validators';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  SelectHTMLAttributes,
} from 'react';
import { analyticsApi } from '@/lib/analytics-api';

const LINKS = [
  { href: '/organization/analytics', label: 'Executive', exact: true },
  { href: '/organization/analytics/pilot', label: 'Pilot Ops' },
  { href: '/organization/analytics/sales', label: 'Sales' },
  { href: '/organization/analytics/inventory', label: 'Inventory' },
  { href: '/organization/analytics/procurement', label: 'Procurement' },
  { href: '/organization/analytics/clinic', label: 'Clinic' },
  { href: '/organization/analytics/spectacle-orders', label: 'Spectacles & Labs' },
  { href: '/organization/analytics/customers', label: 'Customers' },
  { href: '/organization/analytics/finance', label: 'Finance' },
  { href: '/organization/analytics/branches', label: 'Branches' },
  { href: '/organization/analytics/staff', label: 'Staff' },
  { href: '/organization/analytics/custom-reports', label: 'Report Builder' },
  { href: '/organization/analytics/scheduled-reports', label: 'Scheduled' },
];

export function AnalyticsNav() {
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

export function formatInr(amount: number | null | undefined) {
  if (amount === null || amount === undefined) return 'Restricted';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function DatePresetBar({
  preset,
  onPresetChange,
  fromDate,
  toDate,
  onCustomDatesChange,
  search,
  onSearchChange,
  exportCategory,
  exportTitle,
  exportFilters,
}: {
  preset: string;
  onPresetChange: (next: string) => void;
  fromDate?: string;
  toDate?: string;
  onCustomDatesChange?: (from: string, to: string) => void;
  search?: string;
  onSearchChange?: (next: string) => void;
  exportCategory?: string;
  exportTitle?: string;
  exportFilters?: Record<string, unknown>;
}) {
  const handleExport = async (format: 'CSV' | 'XLSX' | 'PDF' | 'JSON') => {
    if (!exportCategory) return;
    const job = await analyticsApi.createExport({
      category: exportCategory,
      format,
      title: exportTitle ?? `${exportCategory} Report`,
      filters: {
        preset,
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
        ...(search ? { search } : {}),
        ...(exportFilters ?? {}),
      },
    });
    const full = await analyticsApi.getExport(job.id);
    let blob: Blob;
    if (full.encoding === 'base64') {
      const bin = atob(full.content);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      blob = new Blob([bytes], { type: full.mimeType });
    } else {
      blob = new Blob([full.content], { type: full.mimeType });
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = full.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-slate-600">Date Range:</span>
        <Select
          value={preset}
          onChange={(e) => onPresetChange(e.target.value)}
          className="w-44"
        >
          {ANALYTICS_DATE_PRESETS.map((p) => (
            <option key={p} value={p}>
              {p.replace(/_/g, ' ')}
            </option>
          ))}
        </Select>
        {preset === 'CUSTOM' && onCustomDatesChange ? (
          <>
            <Input
              type="date"
              value={fromDate ?? ''}
              onChange={(e) => onCustomDatesChange(e.target.value, toDate ?? '')}
              className="w-36"
            />
            <span className="text-slate-400">to</span>
            <Input
              type="date"
              value={toDate ?? ''}
              onChange={(e) => onCustomDatesChange(fromDate ?? '', e.target.value)}
              className="w-36"
            />
          </>
        ) : null}
        {onSearchChange ? (
          <Input
            type="search"
            placeholder="Search..."
            value={search ?? ''}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-44"
          />
        ) : null}
      </div>
      {exportCategory ? (
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => void handleExport('CSV')}>
            Export CSV
          </Button>
          <Button size="sm" variant="outline" onClick={() => void handleExport('XLSX')}>
            Export XLSX
          </Button>
          <Button size="sm" variant="outline" onClick={() => void handleExport('PDF')}>
            Export PDF
          </Button>
          <Button size="sm" variant="outline" onClick={() => void handleExport('JSON')}>
            Export JSON
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function SimpleBarChart({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; value: number }>;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900 mb-3">{title}</h3>
      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">No data in range.</div>
      ) : (
        <div className="space-y-2">
          {items.slice(0, 10).map((item) => {
            const pct = Math.max(2, Math.round((item.value / max) * 100));
            return (
              <div key={item.label} className="text-xs">
                <div className="flex justify-between text-slate-600 mb-0.5">
                  <span className="truncate pr-2">{item.label}</span>
                  <span className="font-medium">{item.value.toLocaleString('en-IN')}</span>
                </div>
                <div className="h-2 w-full rounded bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded bg-[#0f2942]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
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
