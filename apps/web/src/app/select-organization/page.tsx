'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Building2, ChevronRight, Loader2, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert } from '@/components/ui/form-fields';
import {
  ApiClientError,
  apiRequest,
  clearStoredContext,
  MeResponsePayload,
  setStoredBranchId,
  setStoredOrganizationId,
} from '@/lib/api-client';

export default function SelectOrganizationPage() {
  const router = useRouter();

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () =>
      apiRequest<MeResponsePayload>('/auth/me', {
        organizationId: null,
        branchId: null,
      }),
    retry: false,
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

  const handleSelectOrg = (organizationId: string, defaultBranchId: string | null) => {
    setStoredOrganizationId(organizationId);
    setStoredBranchId(defaultBranchId);
    router.push('/select-branch');
  };

  useEffect(() => {
    if (
      meQuery.error instanceof ApiClientError &&
      meQuery.error.statusCode === 401
    ) {
      clearStoredContext();
      router.replace('/login');
    }
  }, [meQuery.error, router]);

  if (
    meQuery.isLoading ||
    (meQuery.error instanceof ApiClientError && meQuery.error.statusCode === 401)
  ) {
    return (
      <AuthShell
        title="Select organization"
        subtitle="Loading your active tenant memberships..."
      >
        <div className="flex items-center justify-center py-8 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      </AuthShell>
    );
  }

  if (meQuery.error) {
    const message =
      meQuery.error instanceof ApiClientError
        ? meQuery.error.message
        : 'Please sign in to view your organizations.';
    return (
      <AuthShell
        title="Session required"
        subtitle="Sign in to select an organization"
      >
        <div className="space-y-4">
          <FormAlert variant="error" message={message} />
          <Link
            href="/login"
            className="flex w-full items-center justify-center rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e3a5f]"
          >
            Go to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  const organizations = meQuery.data?.organizations ?? [];
  const user = meQuery.data?.user;

  return (
    <AuthShell
      title="Select organization"
      subtitle={
        user
          ? `Signed in as ${user.firstName} ${user.lastName} (${user.email})`
          : 'Choose the business workspace to open'
      }
      footer={
        <button
          type="button"
          onClick={() => logoutMutation.mutate()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      }
    >
      {organizations.length === 0 ? (
        <div className="space-y-4">
          <FormAlert
            variant="error"
            message="No active organization memberships were found for this account."
          />
          <Link
            href="/register"
            className="flex w-full items-center justify-center rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e3a5f]"
          >
            Create a new organization
          </Link>
        </div>
      ) : (
        <div className="space-y-2.5">
          {organizations.map((org) => (
            <button
              key={org.id}
              type="button"
              onClick={() => handleSelectOrg(org.id, org.defaultBranchId)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white p-4 text-left transition hover:border-[#0f2942] hover:bg-slate-50"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#0f2942]/10 text-[#0f2942]">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {org.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {org.slug} · {org.currencyCode}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </button>
          ))}
        </div>
      )}
    </AuthShell>
  );
}
