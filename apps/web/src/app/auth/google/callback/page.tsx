'use client';

import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert } from '@/components/ui/form-fields';
import {
  ApiClientError,
  apiRequest,
  AuthResponsePayload,
  setStoredBranchId,
  setStoredOrganizationId,
} from '@/lib/api-client';

function GoogleCallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');
  const triggered = useRef(false);

  const googleMutation = useMutation({
    mutationFn: (authCode: string) =>
      apiRequest<AuthResponsePayload>('/auth/google', {
        method: 'POST',
        body: { code: authCode },
        organizationId: null,
        branchId: null,
      }),
    onSuccess: (data) => {
      if (data.context?.organizationId) {
        setStoredOrganizationId(data.context.organizationId);
      }
      if (data.context?.activeBranchId) {
        setStoredBranchId(data.context.activeBranchId);
      } else {
        setStoredBranchId(null);
      }
      router.replace('/select-organization');
    },
  });

  useEffect(() => {
    if (code && !triggered.current) {
      triggered.current = true;
      googleMutation.mutate(code);
    }
  }, [code, googleMutation]);

  if (oauthError || !code) {
    return (
      <div className="space-y-4">
        <FormAlert
          variant="error"
          message={
            oauthError
              ? `Google sign-in was cancelled or denied (${oauthError}).`
              : 'Missing Google authorization code.'
          }
        />
        <Link
          href="/login"
          className="flex w-full items-center justify-center rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e3a5f]"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  if (googleMutation.error) {
    const message =
      googleMutation.error instanceof ApiClientError
        ? googleMutation.error.message
        : 'Google authentication failed.';
    return (
      <div className="space-y-4">
        <FormAlert variant="error" message={message} />
        <Link
          href="/login"
          className="flex w-full items-center justify-center rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1e3a5f]"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-6 text-slate-600">
      <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
      <p className="text-sm">Completing Google sign-in...</p>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <AuthShell
      title="Google Sign-In"
      subtitle="Verifying your Google Workspace identity"
    >
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-6 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        }
      >
        <GoogleCallbackHandler />
      </Suspense>
    </AuthShell>
  );
}
