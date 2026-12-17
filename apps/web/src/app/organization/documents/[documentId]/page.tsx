'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Download,
  Eye,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { DocumentsNav } from '@/components/documents/documents-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { documentsApi } from '@/lib/documents-api';
import { orgApi } from '@/lib/org-api';

function getErr(err: unknown): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Operation failed';
}

function DocumentDetailContent() {
  const params = useParams<{ documentId: string }>();
  const documentId = params.documentId;
  const queryClient = useQueryClient();

  const [newVersionFile, setNewVersionFile] = useState<File | null>(null);
  const [versionReason, setVersionReason] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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

  const docQuery = useQuery({
    queryKey: ['document-detail', documentId],
    queryFn: () => documentsApi.getDocument(documentId),
    enabled: hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_VIEW),
  });

  const versionsQuery = useQuery({
    queryKey: ['document-versions', documentId],
    queryFn: () => documentsApi.listVersions(documentId),
    enabled: hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_VERSION_HISTORY_VIEW),
  });

  const auditQuery = useQuery({
    queryKey: ['document-audit', documentId],
    queryFn: () => documentsApi.listAuditLogs(documentId),
    enabled: hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_AUDIT_VIEW),
  });

  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['document-detail', documentId] });
    void queryClient.invalidateQueries({ queryKey: ['document-versions', documentId] });
    void queryClient.invalidateQueries({ queryKey: ['document-audit', documentId] });
  };

  const handleDownload = async (versionNumber?: number) => {
    try {
      const blob = await documentsApi.downloadBlob(documentId, versionNumber);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docQuery.data?.originalFileName ?? 'document';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFeedback({ type: 'error', message: getErr(err) });
    }
  };

  const handlePreview = async () => {
    try {
      const blob = await documentsApi.previewBlob(documentId);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setFeedback({ type: 'error', message: getErr(err) });
    }
  };

  const uploadVersionMutation = useMutation({
    mutationFn: () => {
      if (!newVersionFile) throw new Error('Select a file');
      return documentsApi.uploadNewVersion(
        documentId,
        newVersionFile,
        versionReason.trim() || 'Version update',
      );
    },
    onSuccess: () => {
      setNewVersionFile(null);
      setVersionReason('');
      setFeedback({ type: 'success', message: 'New version uploaded.' });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (versionNumber: number) =>
      documentsApi.restoreVersion(
        documentId,
        versionNumber,
        `Restored version ${versionNumber}`,
      ),
    onSuccess: () => {
      setFeedback({ type: 'success', message: 'Version restored.' });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const archiveMutation = useMutation({
    mutationFn: () => documentsApi.archiveDocument(documentId, 'Archived via UI'),
    onSuccess: () => {
      setFeedback({ type: 'success', message: 'Document archived.' });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const restoreDocMutation = useMutation({
    mutationFn: () => documentsApi.restoreDocument(documentId, 'Restored via UI'),
    onSuccess: () => {
      setFeedback({ type: 'success', message: 'Document restored from archive.' });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const recomputeMutation = useMutation({
    mutationFn: () => documentsApi.recomputeRetention(documentId),
    onSuccess: () => {
      setFeedback({ type: 'success', message: 'Retention recomputed.' });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const softDeleteMutation = useMutation({
    mutationFn: () =>
      documentsApi.softDeleteDocument(documentId, deleteReason.trim()),
    onSuccess: () => {
      setShowDeleteConfirm(false);
      setDeleteReason('');
      setFeedback({ type: 'success', message: 'Document soft-deleted.' });
      refreshAll();
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const doc = docQuery.data;

  return (
    <WorkspaceShell
      title={doc ? doc.title : 'Document Details'}
      subtitle={doc ? `${doc.documentNumber} · ${doc.status}` : undefined}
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

        {docQuery.error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {getErr(docQuery.error)}
          </div>
        )}

        {doc && (
          <>
            <div className="flex flex-wrap gap-2">
              {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_PREVIEW) && (
                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                >
                  <Eye className="h-4 w-4" />
                  Preview
                </button>
              )}
              {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD) && (
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                >
                  <Download className="h-4 w-4" />
                  Download
                </button>
              )}
              {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_ARCHIVE) &&
                doc.status !== 'ARCHIVED' && (
                  <button
                    type="button"
                    onClick={() => archiveMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                  >
                    <Archive className="h-4 w-4" />
                    Archive
                  </button>
                )}
              {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_ARCHIVE) &&
                doc.status === 'ARCHIVED' && (
                  <button
                    type="button"
                    onClick={() => restoreDocMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Restore
                  </button>
                )}
              {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_RECOMPUTE) && (
                <button
                  type="button"
                  onClick={() => recomputeMutation.mutate()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
                >
                  <RefreshCw className="h-4 w-4" />
                  Recompute Retention
                </button>
              )}
              {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_DELETE) && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-2 text-sm font-medium text-white"
                >
                  <Trash2 className="h-4 w-4" />
                  Soft Delete
                </button>
              )}
            </div>

            {showDeleteConfirm && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-4">
                <p className="text-sm font-medium text-rose-900">
                  Confirm soft deletion (requires expired retention and zero active legal holds)
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    placeholder="Mandatory deletion reason"
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    className="flex-1 rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={softDeleteMutation.isPending || !deleteReason.trim()}
                    onClick={() => softDeleteMutation.mutate()}
                    className="rounded-lg bg-rose-800 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}

            {previewUrl && (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-800">
                    Document Preview
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(previewUrl);
                      setPreviewUrl(null);
                    }}
                    className="text-xs text-slate-600 underline"
                  >
                    Close Preview
                  </button>
                </div>
                <iframe
                  title="Document preview"
                  src={previewUrl}
                  className="h-96 w-full rounded border border-slate-200"
                />
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
                <h2 className="font-medium text-slate-900">Metadata</h2>
                <dl className="mt-3 space-y-1.5 text-slate-600">
                  <div>File: {doc.originalFileName} ({doc.mimeType})</div>
                  <div>Category: {doc.categoryCode} · Visibility: {doc.visibility}</div>
                  <div>Scan Status: {doc.scanStatus} · Integrity: {doc.integrityStatus}</div>
                  <div>SHA-256: <span className="font-mono text-xs">{doc.checksumSha256}</span></div>
                </dl>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
                <h2 className="font-medium text-slate-900">Retention & Legal Hold</h2>
                <dl className="mt-3 space-y-1.5 text-slate-600">
                  <div>Retention Status: {doc.retentionStatus}</div>
                  <div>
                    Retention Until:{' '}
                    {doc.retentionUntil
                      ? new Date(doc.retentionUntil).toLocaleString()
                      : 'Not set'}
                  </div>
                  <div>
                    Legal Hold: {doc.legalHold ? `ACTIVE (${doc.legalHoldReason ?? 'Held'})` : 'None'}
                  </div>
                </dl>
              </div>
            </div>

            {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_REPLACE) && (
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-medium text-slate-900">
                  Upload New Version
                </h2>
                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  <input
                    type="file"
                    onChange={(e) => setNewVersionFile(e.target.files?.[0] ?? null)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Change reason"
                    value={versionReason}
                    onChange={(e) => setVersionReason(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={uploadVersionMutation.isPending || !newVersionFile}
                    onClick={() => uploadVersionMutation.mutate()}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    <Upload className="h-4 w-4" />
                    Upload Version
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-base font-medium text-slate-900">
                Version History
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Version</th>
                      <th className="py-2 pr-4">File</th>
                      <th className="py-2 pr-4">Scan</th>
                      <th className="py-2 pr-4">Reason</th>
                      <th className="py-2 pr-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(versionsQuery.data ?? []).map((v) => (
                      <tr key={v.id}>
                        <td className="py-2.5 pr-4 font-medium">v{v.versionNumber}</td>
                        <td className="py-2.5 pr-4 text-xs">{v.originalFileName}</td>
                        <td className="py-2.5 pr-4 text-xs">{v.scanStatus}</td>
                        <td className="py-2.5 pr-4 text-xs text-slate-600">
                          {v.changeReason ?? '—'}
                        </td>
                        <td className="py-2.5 pr-4">
                          <div className="flex gap-2">
                            {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD) && (
                              <button
                                type="button"
                                onClick={() => void handleDownload(v.versionNumber)}
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                Download
                              </button>
                            )}
                            {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_VERSION_RESTORE) &&
                              v.versionNumber !== doc.currentVersionNumber && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    restoreVersionMutation.mutate(v.versionNumber)
                                  }
                                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                                >
                                  Restore
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_AUDIT_VIEW) && (
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-medium text-slate-900">
                  Access & Audit History
                </h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">Time</th>
                        <th className="py-2 pr-4">Action</th>
                        <th className="py-2 pr-4">Actor</th>
                        <th className="py-2 pr-4">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(auditQuery.data?.items ?? []).map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 pr-4 text-xs text-slate-500">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2 pr-4 text-xs font-medium">{log.action}</td>
                          <td className="py-2 pr-4 text-xs">{log.actorType}</td>
                          <td className="py-2 pr-4 text-xs text-slate-600">
                            {log.reason ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function DocumentDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-500">Loading document...</div>
      }
    >
      <DocumentDetailContent />
    </Suspense>
  );
}
