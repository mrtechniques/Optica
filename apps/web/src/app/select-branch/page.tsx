'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  LogOut,
  MapPin,
  Shield,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert } from '@/components/ui/form-fields';
import {
  ApiClientError,
  apiRequest,
  clearStoredContext,
  FullClientTenantContext,
  getStoredBranchId,
  setStoredBranchId,
} from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';

export default function SelectBranchPage() {
  const router = useRouter();
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(() =>
    getStoredBranchId(),
  );

  const contextQuery = useQuery({
    queryKey: ['tenant-context', selectedBranchId],
    queryFn: () =>
      apiRequest<FullClientTenantContext>('/auth/context', {
        branchId: selectedBranchId,
      }),
    retry: false,
  });

  const switchMutation = useMutation({
    mutationFn: (branchId: string) => orgApi.switchBranch(branchId),
    onSuccess: (updated) => {
      setStoredBranchId(updated.activeBranchId);
      setSelectedBranchId(updated.activeBranchId);
      router.push('/organization');
    },
  });

  const logoutMutation = useMutation({
    mutationFn: () =>
      apiRequest('/auth/logout', {
        method: 'POST',
        organizationId: null,
        branchId: null,
      }),
    onSettled: () => {
      clearStoredContext();
      router.push('/login');
    },
  });

  const handleSelectBranch = (branchId: string) => {
    switchMutation.mutate(branchId);
  };

  useEffect(() => {
    if (
      contextQuery.error instanceof ApiClientError &&
      contextQuery.error.statusCode === 401
    ) {
      clearStoredContext();
      router.replace('/login');
    }
  }, [contextQuery.error, router]);

  if (
    contextQuery.isLoading ||
    (contextQuery.error instanceof ApiClientError &&
      contextQuery.error.statusCode === 401)
  ) {
    return (
      <AuthShell
        title="Select branch"
        subtitle="Resolving organization permissions and authorized branches..."
      >
        <div className="flex items-center justify-center py-8 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      </AuthShell>
    );
  }

  if (contextQuery.error || !contextQuery.data) {
    const message =
      contextQuery.error instanceof ApiClientError
        ? contextQuery.error.message
        : 'Unable to resolve organization context. Please sign in again.';
    return (
      <AuthShell
        title="Branch context unavailable"
        subtitle="Verify your session and organization selection"
      >
        <div className="space-y-4">
          <FormAlert variant="error" message={message} />
          <div className="flex gap-2">
            <Link
              href="/select-organization"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-center text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Switch organization
            </Link>
            <Link
              href="/login"
              className="flex-1 rounded-lg bg-[#0f2942] px-3 py-2 text-center text-sm font-medium text-white hover:bg-[#1e3a5f]"
            >
              Sign in
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  const ctx = contextQuery.data;

  return (
    <AuthShell
      title={ctx.organizationName}
      subtitle="Select an authorized branch to continue"
      footer={
        <div className="flex items-center justify-between">
          <Link
            href="/select-organization"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Switch organization</span>
          </Link>
          <button
            type="button"
            onClick={() => logoutMutation.mutate()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-800 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-[#0f2942]" />
              {ctx.isOwner
                ? 'Organization Owner (All branches)'
                : ctx.scopeMode === 'all_branches'
                  ? 'Platform Admin (All branches)'
                  : 'Branch-Assigned Staff'}
            </span>
            <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
              Plan: {ctx.planCode ?? 'N/A'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Active permissions: {ctx.permissions.length} · Branch quota:{' '}
            {ctx.maxBranches === null ? 'Unlimited' : ctx.maxBranches}
          </p>
        </div>

        <div className="space-y-2.5">
          {ctx.authorizedBranches.map((branch) => {
            const isActive = ctx.activeBranchId === branch.id;
            return (
              <button
                key={branch.id}
                type="button"
                onClick={() => handleSelectBranch(branch.id)}
                className={`flex w-full items-center justify-between rounded-lg border p-3.5 text-left transition ${
                  isActive
                    ? 'border-[#0f2942] bg-[#0f2942]/5'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-[#0f2942]">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {branch.name}
                      </span>
                      {branch.isHeadquarters ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          HQ
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500">
                      Code: {branch.code}
                      {branch.isManager ? ' · Manager access' : ''}
                    </p>
                  </div>
                </div>
                {isActive ? (
                  <CheckCircle2 className="h-4 w-4 text-[#0f2942]" />
                ) : null}
              </button>
            );
          })}
        </div>

        {ctx.activeBranchId ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              Active branch context set to{' '}
              <span className="font-semibold">{ctx.activeBranchName}</span>.
            </div>
            <Link
              href="/organization"
              className="flex w-full items-center justify-center rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
            >
              Open Organization Workspace
            </Link>
          </div>
        ) : (
          <p className="text-center text-xs text-slate-500">
            Select a branch above to activate its workspace context.
          </p>
        )}
      </div>
    </AuthShell>
  );
}
