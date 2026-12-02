'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { CUSTOMER_CATEGORIES, CUSTOMER_SOURCES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  Plus,
  Search,
  Tag,
  Upload,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { customersApi } from '@/lib/customers-api';
import { orgApi } from '@/lib/org-api';

function CustomersDirectoryContent() {
  const searchParams = useSearchParams();
  const initialTagId = searchParams.get('tagId') ?? '';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE' | 'MERGED' | 'ALL'>('ACTIVE');
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [tagId, setTagId] = useState(initialTagId);
  const [sortBy, setSortBy] = useState<
    'createdAt' | 'displayName' | 'customerNumber' | 'lastInteractionAt'
  >('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const contextQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const tagsQuery = useQuery({
    queryKey: ['customer-tags'],
    queryFn: customersApi.listTags,
  });

  const customersQuery = useQuery({
    queryKey: [
      'customers-list',
      debouncedQ,
      status,
      category,
      source,
      tagId,
      sortBy,
      sortOrder,
      page,
    ],
    queryFn: () =>
      customersApi.listCustomers({
        q: debouncedQ || undefined,
        status,
        category: category || undefined,
        source: source || undefined,
        tagId: tagId || undefined,
        sortBy,
        sortOrder,
        page,
        limit: 15,
      }),
  });

  const ctx = contextQuery.data;
  const perms = new Set(ctx?.permissions ?? []);
  const canCreate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_CREATE);
  const canImport =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_IMPORT);
  const canExport =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_EXPORT);
  const canManageTags =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_TAGS);

  const handleExport = async () => {
    setExportError(null);
    setExporting(true);
    try {
      const { fileName, blob } = await customersApi.exportCsv({
        q: debouncedQ || undefined,
        status,
        category: category || undefined,
        source: source || undefined,
        tagId: tagId || undefined,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to export customers.',
      );
    } finally {
      setExporting(false);
    }
  };

  const items = customersQuery.data?.items ?? [];
  const meta = customersQuery.data?.meta;

  return (
    <WorkspaceShell
      title="Customers & CRM"
      subtitle="Unified organization-wide customer database shared across all active branches"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Customers' },
      ]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {canManageTags ? (
            <Link
              href="/organization/customers/tags"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Tag className="h-3.5 w-3.5" />
              Tags
            </Link>
          ) : null}
          {canImport ? (
            <Link
              href="/organization/customers/import"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </Link>
          ) : null}
          {canExport ? (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          ) : null}
          {canCreate ? (
            <Link
              href="/organization/customers/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#173b5c]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Customer
            </Link>
          ) : null}
        </div>
      }
    >
      <div className="space-y-4">
        {exportError ? (
          <FormAlert variant="error" message={exportError} />
        ) : null}
        {customersQuery.error ? (
          <FormAlert
            variant="error"
            message={
              customersQuery.error instanceof ApiClientError
                ? customersQuery.error.message
                : 'Unable to load customers.'
            }
          />
        ) : null}

        <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-6 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, CUS-000001, mobile, email, C/O, or family member..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f2942] focus:outline-none"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setStatus(
                e.target.value as 'ACTIVE' | 'INACTIVE' | 'MERGED' | 'ALL',
              );
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
          >
            <option value="ACTIVE">Active Customers</option>
            <option value="INACTIVE">Inactive Customers</option>
            <option value="MERGED">Merged Records</option>
            <option value="ALL">All Statuses</option>
          </select>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Categories</option>
            {CUSTOMER_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={tagId}
            onChange={(e) => {
              setTagId(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Tags</option>
            {(tagsQuery.data ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <div className="flex gap-1.5">
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as
                    | 'createdAt'
                    | 'displayName'
                    | 'customerNumber'
                    | 'lastInteractionAt',
                )
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-900"
            >
              <option value="createdAt">Sort: Registered</option>
              <option value="displayName">Sort: Name</option>
              <option value="customerNumber">Sort: Number</option>
              <option value="lastInteractionAt">Sort: Last Activity</option>
            </select>
            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))
              }
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Toggle sort direction"
            >
              {sortOrder === 'desc' ? '↓' : '↑'}
            </button>
          </div>

          <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5">
                <span>Source:</span>
                <select
                  value={source}
                  onChange={(e) => {
                    setSource(e.target.value);
                    setPage(1);
                  }}
                  className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-800"
                >
                  <option value="">Any</option>
                  {CUSTOMER_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div>
              {meta ? (
                <span>
                  Showing <strong>{items.length}</strong> of{' '}
                  <strong>{meta.total}</strong> customers
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          {customersQuery.isLoading ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Loading organization customers...
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <UserCheck className="h-8 w-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-800">
                No matching customers found
              </div>
              <p className="text-xs text-slate-500">
                Adjust filters or register a new customer profile.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Customer #</th>
                    <th className="px-4 py-3 font-semibold">Name & Tags</th>
                    <th className="px-4 py-3 font-semibold">Phone</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Registered</th>
                    <th className="px-4 py-3 font-semibold">Last Activity</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-medium text-slate-700">
                        {c.customerNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/organization/customers/${c.id}`}
                            className="font-semibold text-[#0f2942] hover:underline"
                          >
                            {c.displayName}
                          </Link>
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              c.accountRole === 'PRIMARY_ACCOUNT_HOLDER'
                                ? 'bg-indigo-50 text-indigo-800'
                                : c.accountRole === 'FAMILY_MEMBER'
                                  ? 'bg-sky-50 text-sky-800'
                                  : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {c.accountRole === 'PRIMARY_ACCOUNT_HOLDER'
                              ? 'Primary Account'
                              : c.accountRole === 'FAMILY_MEMBER'
                                ? 'Family Member'
                                : 'Independent'}
                          </span>
                        </div>
                        {c.careOfName || c.primaryAccountHolder ? (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            C/O: {c.careOfName || c.primaryAccountHolder?.displayName}
                          </div>
                        ) : null}
                        {c.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {c.tags.map((t) => (
                              <span
                                key={t.id}
                                className="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-700"
                              >
                                {t.name}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {c.primaryPhone || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {c.email || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {c.category}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            c.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : c.status === 'MERGED'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {c.lastInteractionAt
                          ? new Date(c.lastInteractionAt).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/organization/customers/${c.id}`}
                          className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <span>
                Page {meta.page} of {meta.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-slate-300 bg-white px-3 py-1 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </WorkspaceShell>
  );
}

export default function CustomersDirectoryPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
          Loading customers...
        </div>
      }
    >
      <CustomersDirectoryContent />
    </Suspense>
  );
}
