'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Loader2,
  Search,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DocumentsNav } from '@/components/documents/documents-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { documentsApi } from '@/lib/documents-api';
import { orgApi } from '@/lib/org-api';

function formatBytes(val: string | number | null | undefined): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let size = n;
  while (size >= 1024 && idx < units.length - 1) {
    size /= 1024;
    idx++;
  }
  return `${size.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export default function DocumentsOverviewDirectoryPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [retentionFilter, setRetentionFilter] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [showUpload, setShowUpload] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('GENERAL_DOCUMENT');
  const [uploadDocType, setUploadDocType] = useState('OTHER');
  const [uploadVisibility, setUploadVisibility] = useState('ORGANIZATION');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });
  const ctx = ctxQuery.data;
  const hasPerm = (p: string) =>
    Boolean(ctx?.isOwner || ctx?.isSuperAdmin || ctx?.permissions.includes(p));

  const canView = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_VIEW);
  const canUpload = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_UPLOAD);

  const overviewQuery = useQuery({
    queryKey: ['documents-overview'],
    queryFn: documentsApi.getOverview,
    enabled: canView,
  });

  const docsQuery = useQuery({
    queryKey: [
      'documents-directory',
      search,
      statusFilter,
      categoryFilter,
      retentionFilter,
      sortBy,
      sortOrder,
      page,
    ],
    queryFn: () =>
      documentsApi.listDocuments({
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        categoryCode: categoryFilter.trim() || undefined,
        retentionStatus: retentionFilter || undefined,
        sortBy,
        sortOrder,
        page,
        limit: 20,
      }),
    enabled: canView,
  });

  const uploadMutation = useMutation({
    mutationFn: () => {
      if (!uploadFile) throw new Error('Select a file to upload');
      return documentsApi.uploadNewDocument({
        title: uploadTitle.trim() || uploadFile.name,
        categoryCode: uploadCategory,
        documentType: uploadDocType,
        visibility: uploadVisibility,
        file: uploadFile,
      });
    },
    onSuccess: () => {
      setShowUpload(false);
      setUploadTitle('');
      setUploadFile(null);
      setFeedback({ type: 'success', message: 'Document uploaded successfully.' });
      void queryClient.invalidateQueries({ queryKey: ['documents-overview'] });
      void queryClient.invalidateQueries({ queryKey: ['documents-directory'] });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Upload failed';
      setFeedback({ type: 'error', message: msg });
    },
  });

  const overview = overviewQuery.data;

  return (
    <WorkspaceShell
      title="Document & File Management"
      subtitle="Centralized tenant-scoped document repository, retention governance, and storage health"
      actions={
        canUpload ? (
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            Upload Document
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6 p-6">
        <DocumentsNav />

        {feedback && (
          <div
            className={`rounded-lg border p-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.message}
          </div>
        )}

        {!canView && !ctxQuery.isLoading ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            You do not have permission to view documents.
          </div>
        ) : (
          <>
            {showUpload && canUpload && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-base font-medium text-slate-900">
                  Upload New Document
                </h2>
                <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                  <input
                    type="text"
                    placeholder="Document Title"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="GENERAL_DOCUMENT">GENERAL_DOCUMENT</option>
                    <option value="INVOICE_DOCUMENT">INVOICE_DOCUMENT</option>
                    <option value="SUPPLIER_INVOICE">SUPPLIER_INVOICE</option>
                    <option value="CUSTOMER_ID">CUSTOMER_ID</option>
                  </select>
                  <select
                    value={uploadVisibility}
                    onChange={(e) => setUploadVisibility(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="ORGANIZATION">ORGANIZATION</option>
                    <option value="BRANCH">BRANCH</option>
                    <option value="PRIVATE">PRIVATE</option>
                    <option value="PORTAL_SHARED">PORTAL_SHARED</option>
                  </select>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.csv,.txt"
                    onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={uploadMutation.isPending || !uploadFile}
                    onClick={() => uploadMutation.mutate()}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {uploadMutation.isPending && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    Start Upload
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUpload(false)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {overview && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Total / Available</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">
                    {overview.counts.totalDocuments} / {overview.counts.available}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Archived / Deleted</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">
                    {overview.counts.archived} / {overview.counts.deleted}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Quarantined / Pending Scan</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">
                    {overview.counts.quarantined} / {overview.counts.pendingScan}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Storage Utilization</p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">
                    {formatBytes(overview.storage.usedBytes)}
                    {overview.storage.maxBytes
                      ? ` / ${formatBytes(overview.storage.maxBytes)}`
                      : ' (Unlimited)'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Pending Uploads / Health</p>
                  <p className="mt-1 text-sm font-medium text-slate-800">
                    {overview.counts.pendingUploadSessions} active |{' '}
                    {overview.health.storageProvider.toUpperCase()} /{' '}
                    {overview.health.scannerProvider.toUpperCase()}
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="grid gap-3 md:grid-cols-5">
                <div className="relative md:col-span-2">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search title, document #, or filename"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Active & Archived (Default)</option>
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="SCAN_NOT_CONFIGURED">SCAN_NOT_CONFIGURED</option>
                  <option value="PENDING_SCAN">PENDING_SCAN</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                  <option value="QUARANTINED">QUARANTINED</option>
                  <option value="DELETED">DELETED</option>
                  <option value="DELETION_PENDING">DELETION_PENDING</option>
                  <option value="PURGED">PURGED</option>
                </select>
                <select
                  value={retentionFilter}
                  onChange={(e) => {
                    setRetentionFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">All Retention Statuses</option>
                  <option value="ASSIGNED">ASSIGNED</option>
                  <option value="UNASSIGNED">UNASSIGNED</option>
                  <option value="PENDING_ANCHOR">PENDING_ANCHOR</option>
                </select>
                <div className="flex gap-2">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-2 py-2 text-sm"
                  >
                    <option value="createdAt">Newest</option>
                    <option value="title">Title</option>
                    <option value="fileSizeBytes">Size</option>
                    <option value="status">Status</option>
                  </select>
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-2 text-sm"
                  >
                    <option value="desc">Desc</option>
                    <option value="asc">Asc</option>
                  </select>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Document</th>
                      <th className="py-2 pr-4">Category</th>
                      <th className="py-2 pr-4">Size</th>
                      <th className="py-2 pr-4">Ver</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Retention</th>
                      <th className="py-2 pr-4">Uploaded</th>
                      <th className="py-2 pr-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(docsQuery.data?.items ?? []).map((doc) => (
                      <tr key={doc.id}>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2 font-medium text-slate-900">
                            <FileText className="h-4 w-4 text-slate-400" />
                            <span>{doc.title}</span>
                          </div>
                          <div className="text-xs text-slate-500">
                            {doc.documentNumber} · {doc.originalFileName}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs">{doc.categoryCode}</td>
                        <td className="py-3 pr-4 text-xs">
                          {formatBytes(doc.fileSizeBytes)}
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          v{doc.currentVersionNumber}
                        </td>
                        <td className="py-3 pr-4 text-xs font-medium">
                          {doc.status}
                          {doc.legalHold && (
                            <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">
                              HOLD
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs">{doc.retentionStatus}</td>
                        <td className="py-3 pr-4 text-xs text-slate-500">
                          {new Date(doc.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 pr-4">
                          <Link
                            href={`/organization/documents/${doc.id}`}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Details
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {!docsQuery.isLoading && (docsQuery.data?.items ?? []).length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-sm text-slate-500">
                          No documents match the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Total: {docsQuery.data?.total ?? 0} documents (Page {page})
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page * 20 >= (docsQuery.data?.total ?? 0)}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
