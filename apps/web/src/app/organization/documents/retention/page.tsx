'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DocumentsNav } from '@/components/documents/documents-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { documentsApi, LegalHoldCaseItem } from '@/lib/documents-api';
import { orgApi } from '@/lib/org-api';

function getErr(err: unknown): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Operation failed';
}

export default function DocumentsRetentionAndLegalHoldsPage() {
  const queryClient = useQueryClient();
  const [scopeFilter, setScopeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [policyCode, setPolicyCode] = useState('');
  const [policyName, setPolicyName] = useState('');
  const [categoryCode, setCategoryCode] = useState('GENERAL_DOCUMENT');
  const [retentionDays, setRetentionDays] = useState('365');
  const [requiresLegalReview, setRequiresLegalReview] = useState(true);

  const [holdScope, setHoldScope] = useState('DOCUMENT');
  const [holdTargetId, setHoldTargetId] = useState('');
  const [holdReason, setHoldReason] = useState('');

  const [selectedHold, setSelectedHold] = useState<LegalHoldCaseItem | null>(null);
  const [holdActionType, setHoldActionType] = useState<'extend' | 'release' | null>(
    null,
  );
  const [holdActionReason, setHoldActionReason] = useState('');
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

  const canViewRet = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_VIEW);
  const canManageRet = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_RETENTION_MANAGE);
  const canViewHold = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_VIEW);
  const canManageHold = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_MANAGE);
  const canReleaseHold = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_LEGAL_HOLD_RELEASE);

  const policiesQuery = useQuery({
    queryKey: ['document-retention-policies'],
    queryFn: documentsApi.listRetentionPolicies,
    enabled: canViewRet,
  });

  const holdsQuery = useQuery({
    queryKey: ['document-legal-holds', scopeFilter, statusFilter],
    queryFn: () =>
      documentsApi.listLegalHolds(
        scopeFilter || undefined,
        statusFilter || undefined,
      ),
    enabled: canViewHold,
  });

  const eventsQuery = useQuery({
    queryKey: ['document-legal-hold-events', selectedHold?.id],
    queryFn: () => documentsApi.listLegalHoldEvents(selectedHold!.id),
    enabled: Boolean(selectedHold) && canViewHold,
  });

  const createPolicyMutation = useMutation({
    mutationFn: () =>
      documentsApi.createRetentionPolicy({
        policyCode: policyCode.trim(),
        name: policyName.trim(),
        categoryCode: categoryCode.trim() || undefined,
        anchorType: 'UPLOAD_DATE',
        retentionDays: Number(retentionDays) || 365,
        requiresLegalReview,
      }),
    onSuccess: () => {
      setPolicyCode('');
      setPolicyName('');
      setFeedback({ type: 'success', message: 'Retention policy created.' });
      void queryClient.invalidateQueries({
        queryKey: ['document-retention-policies'],
      });
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const placeHoldMutation = useMutation({
    mutationFn: () =>
      documentsApi.placeLegalHold({
        scopeType: holdScope,
        targetId: holdTargetId.trim(),
        reason: holdReason.trim(),
      }),
    onSuccess: () => {
      setHoldTargetId('');
      setHoldReason('');
      setFeedback({ type: 'success', message: 'Legal hold placed.' });
      void queryClient.invalidateQueries({ queryKey: ['document-legal-holds'] });
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  const holdActionMutation = useMutation({
    mutationFn: async () => {
      if (!selectedHold || !holdActionType) return;
      if (holdActionType === 'extend') {
        return documentsApi.extendLegalHold(
          selectedHold.id,
          holdActionReason.trim(),
        );
      }
      return documentsApi.releaseLegalHold(
        selectedHold.id,
        holdActionReason.trim(),
      );
    },
    onSuccess: () => {
      setHoldActionType(null);
      setHoldActionReason('');
      setFeedback({ type: 'success', message: 'Legal hold updated.' });
      void queryClient.invalidateQueries({ queryKey: ['document-legal-holds'] });
      void queryClient.invalidateQueries({
        queryKey: ['document-legal-hold-events', selectedHold?.id],
      });
    },
    onError: (err) => setFeedback({ type: 'error', message: getErr(err) }),
  });

  return (
    <WorkspaceShell
      title="Retention Policies & Legal Holds"
      subtitle="Policy versioning, statutory fail-closed enforcement, and multi-scope legal hold governance"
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

        {canViewRet && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-900">
              Retention Policies
            </h2>

            {canManageRet && (
              <div className="mt-3 grid gap-3 md:grid-cols-5">
                <input
                  type="text"
                  placeholder="Policy Code"
                  value={policyCode}
                  onChange={(e) => setPolicyCode(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Policy Name"
                  value={policyName}
                  onChange={(e) => setPolicyName(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Category Code"
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  placeholder="Days"
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={requiresLegalReview}
                      onChange={(e) => setRequiresLegalReview(e.target.checked)}
                    />
                    2-Person Review
                  </label>
                  <button
                    type="button"
                    disabled={!policyCode.trim() || !policyName.trim()}
                    onClick={() => createPolicyMutation.mutate()}
                    className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Create
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Code (Ver)</th>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Scope / Category</th>
                    <th className="py-2 pr-4">Days</th>
                    <th className="py-2 pr-4">Legal Review</th>
                    <th className="py-2 pr-4">Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(policiesQuery.data ?? []).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs">
                        {p.policyCode} (v{p.version})
                      </td>
                      <td className="py-2.5 pr-4">{p.name}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {p.scope} · {p.categoryCode ?? 'ALL'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{p.retentionDays}d</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {p.requiresLegalReview ? 'Required' : 'No'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {p.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {canViewHold && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium text-slate-900">
                Legal Hold Directory ({holdsQuery.data?.total ?? 0})
              </h2>
              <div className="flex gap-2">
                <select
                  value={scopeFilter}
                  onChange={(e) => setScopeFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Scopes</option>
                  <option value="DOCUMENT">DOCUMENT</option>
                  <option value="CUSTOMER">CUSTOMER</option>
                  <option value="PATIENT">PATIENT</option>
                  <option value="INVOICE">INVOICE</option>
                  <option value="ORGANIZATION">ORGANIZATION</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="RELEASED">RELEASED</option>
                </select>
              </div>
            </div>

            {canManageHold && (
              <div className="mt-3 grid gap-3 md:grid-cols-4">
                <select
                  value={holdScope}
                  onChange={(e) => setHoldScope(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="DOCUMENT">DOCUMENT</option>
                  <option value="CUSTOMER">CUSTOMER</option>
                  <option value="PATIENT">PATIENT</option>
                  <option value="INVOICE">INVOICE</option>
                  <option value="ORGANIZATION">ORGANIZATION</option>
                </select>
                <input
                  type="text"
                  placeholder="Target UUID"
                  value={holdTargetId}
                  onChange={(e) => setHoldTargetId(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Mandatory hold reason"
                  value={holdReason}
                  onChange={(e) => setHoldReason(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={!holdTargetId.trim() || !holdReason.trim()}
                  onClick={() => placeHoldMutation.mutate()}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Place Legal Hold
                </button>
              </div>
            )}

            {selectedHold && holdActionType && (
              <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                <p className="text-xs font-medium text-amber-900">
                  {holdActionType.toUpperCase()} Hold {selectedHold.id}
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    placeholder="Mandatory reason"
                    value={holdActionReason}
                    onChange={(e) => setHoldActionReason(e.target.value)}
                    className="flex-1 rounded border border-amber-300 bg-white px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={!holdActionReason.trim()}
                    onClick={() => holdActionMutation.mutate()}
                    className="rounded bg-amber-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setHoldActionType(null)}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Scope</th>
                    <th className="py-2 pr-4">Target ID</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Reason</th>
                    <th className="py-2 pr-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(holdsQuery.data?.items ?? []).map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-4 text-xs font-medium">{h.scopeType}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{h.targetId}</td>
                      <td className="py-2.5 pr-4 text-xs">{h.status}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">{h.reason}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedHold(h);
                              setHoldActionType(null);
                            }}
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          >
                            Events
                          </button>
                          {h.status === 'ACTIVE' && canManageHold && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedHold(h);
                                setHoldActionType('extend');
                              }}
                              className="rounded border border-slate-300 px-2 py-1 text-xs"
                            >
                              Extend
                            </button>
                          )}
                          {h.status === 'ACTIVE' && canReleaseHold && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedHold(h);
                                setHoldActionType('release');
                              }}
                              className="rounded bg-rose-700 px-2 py-1 text-xs text-white"
                            >
                              Release
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedHold && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-medium text-slate-900">
                  Immutable Event History for Hold {selectedHold.id}
                </h3>
                <ul className="mt-2 space-y-1 text-xs text-slate-700">
                  {(eventsQuery.data ?? []).map((ev) => (
                    <li key={ev.id}>
                      {new Date(ev.createdAt).toLocaleString()} —{' '}
                      <strong>{ev.action}</strong>: {ev.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
