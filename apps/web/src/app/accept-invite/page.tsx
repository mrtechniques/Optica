'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  AcceptInvitationFormInput,
  acceptInvitationFormSchema,
} from '@optica/validators';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import {
  ApiClientError,
  apiRequest,
  AuthResponsePayload,
  setStoredBranchId,
  setStoredOrganizationId,
} from '@/lib/api-client';

interface InvitationPreview {
  id: string;
  email: string;
  organization: { id: string; name: string; slug: string };
  role: { id: string; name: string; code: string };
  branchIds: string[];
  expiresAt: string;
}

function AcceptInviteForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<AcceptInvitationFormInput>({
    resolver: zodResolver(acceptInvitationFormSchema),
    defaultValues: {
      token: initialToken,
      firstName: '',
      lastName: '',
      password: '',
    },
  });

  useEffect(() => {
    if (initialToken) {
      setValue('token', initialToken);
    }
  }, [initialToken, setValue]);

  const tokenValue = useWatch({ control, name: 'token' }) ?? '';

  const previewQuery = useQuery({
    queryKey: ['invitation-preview', tokenValue],
    enabled: tokenValue.length >= 10,
    queryFn: () =>
      apiRequest<InvitationPreview>(
        `/auth/invitations/${encodeURIComponent(tokenValue)}`,
        { organizationId: null, branchId: null },
      ),
    retry: false,
  });

  const acceptMutation = useMutation({
    mutationFn: (payload: AcceptInvitationFormInput) =>
      apiRequest<AuthResponsePayload>('/auth/invitations/accept', {
        method: 'POST',
        body: payload,
        organizationId: null,
        branchId: null,
      }),
    onSuccess: (data) => {
      if (data.context?.organizationId) {
        setStoredOrganizationId(data.context.organizationId);
      }
      if (data.context?.activeBranchId) {
        setStoredBranchId(data.context.activeBranchId);
      }
      router.push('/select-branch');
    },
  });

  const errorMessage =
    acceptMutation.error instanceof ApiClientError
      ? acceptMutation.error.message
      : previewQuery.error instanceof ApiClientError
        ? previewQuery.error.message
        : null;

  return (
    <form
      onSubmit={handleSubmit((values) => acceptMutation.mutate(values))}
      className="space-y-4"
    >
      {errorMessage ? <FormAlert variant="error" message={errorMessage} /> : null}

      {previewQuery.data ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
          <p>
            <span className="font-medium text-slate-900">Organization:</span>{' '}
            {previewQuery.data.organization.name}
          </p>
          <p>
            <span className="font-medium text-slate-900">Invited email:</span>{' '}
            {previewQuery.data.email}
          </p>
          <p>
            <span className="font-medium text-slate-900">Assigned role:</span>{' '}
            {previewQuery.data.role.name} ({previewQuery.data.branchIds.length}{' '}
            branch{previewQuery.data.branchIds.length === 1 ? '' : 'es'})
          </p>
        </div>
      ) : null}

      <TextInput
        label="Invitation token"
        placeholder="Paste invitation token"
        error={errors.token?.message}
        {...register('token')}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextInput
          label="First name"
          placeholder="Priya"
          error={errors.firstName?.message}
          {...register('firstName')}
        />
        <TextInput
          label="Last name"
          placeholder="Sharma"
          error={errors.lastName?.message}
          {...register('lastName')}
        />
      </div>

      <TextInput
        label="Set password"
        type="password"
        placeholder="Min. 8 chars, upper, lower & number"
        error={errors.password?.message}
        {...register('password')}
      />

      <button
        type="submit"
        disabled={acceptMutation.isPending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1e3a5f] disabled:opacity-60"
      >
        {acceptMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <CheckCircle2 className="h-4 w-4" />
        )}
        <span>Accept invitation &amp; join</span>
      </button>
    </form>
  );
}

export default function AcceptInvitePage() {
  return (
    <AuthShell
      title="Accept organization invitation"
      subtitle="Join your optical team with your assigned branches and role"
      footer={
        <span>
          Already joined?{' '}
          <Link
            href="/login"
            className="font-medium text-[#0f2942] hover:underline"
          >
            Sign in
          </Link>
        </span>
      }
    >
      <Suspense fallback={<p className="text-sm text-slate-500">Loading invitation...</p>}>
        <AcceptInviteForm />
      </Suspense>
    </AuthShell>
  );
}
