'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ResetPasswordFormInput,
  resetPasswordFormSchema,
} from '@optica/validators';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError, apiRequest } from '@/lib/api-client';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ResetPasswordFormInput>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: {
      token: initialToken,
      newPassword: '',
      confirmPassword: '',
    },
  });

  useEffect(() => {
    if (initialToken) {
      setValue('token', initialToken);
    }
  }, [initialToken, setValue]);

  const resetMutation = useMutation({
    mutationFn: (payload: ResetPasswordFormInput) =>
      apiRequest<{ reset: true }>('/auth/reset-password', {
        method: 'POST',
        body: { token: payload.token, newPassword: payload.newPassword },
        organizationId: null,
        branchId: null,
      }),
  });

  const errorMessage =
    resetMutation.error instanceof ApiClientError
      ? resetMutation.error.message
      : null;

  return (
    <form
      onSubmit={handleSubmit((values) => resetMutation.mutate(values))}
      className="space-y-4"
    >
      {errorMessage ? (
        <FormAlert variant="error" message={errorMessage} />
      ) : null}

      {resetMutation.isSuccess ? (
        <FormAlert
          variant="success"
          message="Your password has been reset and existing sessions were revoked. You may now sign in."
        />
      ) : null}

      <TextInput
        label="Reset token"
        placeholder="Paste reset token"
        error={errors.token?.message}
        {...register('token')}
      />

      <TextInput
        label="New password"
        type="password"
        placeholder="Min. 8 chars, upper, lower & number"
        error={errors.newPassword?.message}
        {...register('newPassword')}
      />

      <TextInput
        label="Confirm new password"
        type="password"
        placeholder="Re-enter new password"
        error={errors.confirmPassword?.message}
        {...register('confirmPassword')}
      />

      <button
        type="submit"
        disabled={resetMutation.isPending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1e3a5f] disabled:opacity-60"
      >
        {resetMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <KeyRound className="h-4 w-4" />
        )}
        <span>Reset password</span>
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Set a new password"
      subtitle="Enter your recovery token and choose a strong password"
      footer={
        <Link
          href="/login"
          className="font-medium text-[#0f2942] hover:underline"
        >
          Back to sign in
        </Link>
      }
    >
      <Suspense fallback={<p className="text-sm text-slate-500">Loading reset form...</p>}>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  );
}
