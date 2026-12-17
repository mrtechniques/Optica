'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import { DocumentsNav } from '@/components/documents/documents-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import {
  DocumentPurgeRequestItem,
  documentsPurgeApi,
} from '@/lib/documents-purge-api';
import { orgApi } from '@/lib/org-api';

function getErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Operation failed';
}

export default function DocumentPurgeRequestsPage() {
  const queryClient = useQueryClient();
  const [documentIdInput, setDocumentIdInput] = useState('');
  const [requestReasonInput, setRequestReasonInput] = useState('');
  const [decisionReason, setDecisionReason] = useState('');
  const [activeAction, setActiveAction] = useState<{
    type: 'approve' | 'reject' | 'cancel';
    request: DocumentPurgeRequestItem;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const ctx = ctxQuery.data;
  const hasPerm = (perm: string) =>
    Boolean(ctx?.isOwner || ctx?.isSuperAdmin || ctx?.permissions.includes(perm));

  const canView = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW);
  const canCreate = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_CREATE);
  const canApprove = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_APPROVE);
  const canReject = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_REJECT);
  const canCancel = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_CANCEL);

  const requestsQuery = useQuery({
    queryKey: ['document-purge-requests'],
    queryFn: () => documentsPurgeApi.listRequests(),
    enabled: canView,
  });

  const tasksQuery = useQuery({
    queryKey: ['document-purge-tasks'],
    queryFn: () => documentsPurgeApi.listTasks(),
    enabled: canView,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['document-purge-requests'] });
    void queryClient.invalidateQueries({ queryKey: ['document-purge-tasks'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      documentsPurgeApi.createRequest(
        documentIdInput.trim(),
        requestReasonInput.trim(),
      ),
    onSuccess: () => {
      setDocumentIdInput('');
      setRequestReasonInput('');
      setFeedback({ type: 'success', message: 'Purge request created.' });
      invalidateAll();
    },
    onError: (err) => {
      setFeedback({ type: 'error', message: getErrorMessage(err) });
    },
  });

  const decideMutation = useMutation({
    mutationFn: async () => {
      if (!activeAction) return;
      const reason = decisionReason.trim();
      if (activeAction.type === 'approve') {
        return documentsPurgeApi.approveRequest(activeAction.request.id, reason);
      }
      if (activeAction.type === 'reject') {
        return documentsPurgeApi.rejectRequest(activeAction.request.id, reason);
      }
      return documentsPurgeApi.cancelRequest(activeAction.request.id, reason);
    },
    onSuccess: () => {
      setActiveAction(null);
      setDecisionReason('');
      setFeedback({ type: 'success', message: 'Purge request updated.' });
      invalidateAll();
    },
    onError: (err) => {
      setFeedback({ type: 'error', message: getErrorMessage(err) });
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: (requestId: string) => documentsPurgeApi.createTask(requestId),
    onSuccess: () => {
      setFeedback({ type: 'success', message: 'Durable purge task created.' });
      invalidateAll();
    },
    onError: (err) => {
      setFeedback({ type: 'error', message: getErrorMessage(err) });
    },
  });

  return (
    <WorkspaceShell title="Document Permanent Deletion & Purge Governance">
      <div className="space-y-6 p-6">
        <DocumentsNav />
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Document Permanent Deletion & Purge Governance
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Two-person deletion approval workflow, eligibility verification, and durable purge task tracking.
          </p>
        </div>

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
            You do not have permission to view document purge requests.
          </div>
        ) : (
          <>
            {canCreate && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-base font-medium text-slate-900">
                  Request Permanent Deletion
                </h2>
                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    placeholder="Soft-deleted Document UUID"
                    value={documentIdInput}
                    onChange={(e) => setDocumentIdInput(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Mandatory deletion reason"
                    value={requestReasonInput}
                    onChange={(e) => setRequestReasonInput(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={
                      createMutation.isPending ||
                      !documentIdInput.trim() ||
                      !requestReasonInput.trim()
                    }
                    onClick={() => createMutation.mutate()}
                    className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {createMutation.isPending && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Submit Request
                  </button>
                </div>
              </div>
            )}

            {activeAction && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
                <p className="text-sm font-medium text-amber-900">
                  Confirm {activeAction.type.toUpperCase()} for document{' '}
                  {activeAction.request.documentId}
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    placeholder="Mandatory decision reason"
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={decideMutation.isPending || !decisionReason.trim()}
                    onClick={() => decideMutation.mutate()}
                    className="rounded-lg bg-amber-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveAction(null);
                      setDecisionReason('');
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-medium text-slate-900">
                Deletion Requests ({requestsQuery.data?.total ?? 0})
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Document</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Reason</th>
                      <th className="py-2 pr-4">Legal Review</th>
                      <th className="py-2 pr-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(requestsQuery.data?.items ?? []).map((req) => (
                      <tr key={req.id}>
                        <td className="py-3 pr-4 font-mono text-xs">{req.documentId}</td>
                        <td className="py-3 pr-4 font-medium">{req.status}</td>
                        <td className="py-3 pr-4 text-slate-600">{req.requestReason}</td>
                        <td className="py-3 pr-4">
                          {req.requiresLegalReview ? 'Required (2-person)' : 'Standard'}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap gap-2">
                            {req.status === 'REQUESTED' && canApprove && (
                              <button
                                type="button"
                                onClick={() => setActiveAction({ type: 'approve', request: req })}
                                className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white"
                              >
                                Approve
                              </button>
                            )}
                            {req.status === 'REQUESTED' && canReject && (
                              <button
                                type="button"
                                onClick={() => setActiveAction({ type: 'reject', request: req })}
                                className="rounded bg-rose-700 px-2.5 py-1 text-xs font-medium text-white"
                              >
                                Reject
                              </button>
                            )}
                            {(req.status === 'REQUESTED' || req.status === 'APPROVED') &&
                              canCancel && (
                                <button
                                  type="button"
                                  onClick={() => setActiveAction({ type: 'cancel', request: req })}
                                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                                >
                                  Cancel
                                </button>
                              )}
                            {req.status === 'APPROVED' && canApprove && (
                              <button
                                type="button"
                                onClick={() => createTaskMutation.mutate(req.id)}
                                className="rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-white"
                              >
                                Queue Purge Task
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

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-medium text-slate-900">
                Purge Execution Tasks ({tasksQuery.data?.total ?? 0})
              </h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-4">Document</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 pr-4">Versions</th>
                      <th className="py-2 pr-4">Quota Released</th>
                      <th className="py-2 pr-4">Notes / Block Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(tasksQuery.data?.items ?? []).map((task) => (
                      <tr key={task.id}>
                        <td className="py-3 pr-4 font-mono text-xs">{task.documentId}</td>
                        <td className="py-3 pr-4 font-medium">
                          <span className="inline-flex items-center gap-1">
                            {task.status === 'COMPLETED' && (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            )}
                            {task.status === 'BLOCKED' && (
                              <ShieldAlert className="h-4 w-4 text-rose-600" />
                            )}
                            {(task.status === 'FAILED_RETRYABLE' ||
                              task.status === 'UNCERTAIN_STORAGE') && (
                              <AlertTriangle className="h-4 w-4 text-amber-600" />
                            )}
                            {task.status === 'PENDING' && (
                              <Clock className="h-4 w-4 text-slate-500" />
                            )}
                            {task.status === 'CANCELLED' && (
                              <XCircle className="h-4 w-4 text-slate-400" />
                            )}
                            {task.status}
                          </span>
                        </td>
                        <td className="py-3 pr-4">
                          {task.completedVersions} / {task.totalVersions}
                        </td>
                        <td className="py-3 pr-4">
                          {task.quotaReleased ? `${task.quotaReleasedBytes} B` : 'Pending'}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600">
                          {task.blockedReason ?? task.lastErrorMessage ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
