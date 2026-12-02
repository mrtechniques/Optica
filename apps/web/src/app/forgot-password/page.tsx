'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ForgotPasswordFormInput,
  forgotPasswordFormSchema,
} from '@optica/validators';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Mail } from 'lucide-react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError, apiRequest } from '@/lib/api-client';

export default function ForgotPasswordPage() {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordFormInput>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: { email: '' },
  });

  const forgotMutation = useMutation({
    mutationFn: (payload: ForgotPasswordFormInput) =>
      apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: payload,
        organizationId: null,
        branchId: null,
      }),
  });

  const errorMessage =
    forgotMutation.error instanceof ApiClientError
      ? forgotMutation.error.message
      : null;

  return (
    <AuthShell
      title="Recover your password"
      subtitle="Enter your work email to receive password reset instructions"
      footer={
        <Link
          href="/login"
          className="font-medium text-[#0f2942] hover:underline"
        >
          Back to sign in
        </Link>
      }
    >
      <form
        onSubmit={handleSubmit((values) => forgotMutation.mutate(values))}
        className="space-y-4"
      >
        {errorMessage ? (
          <FormAlert variant="error" message={errorMessage} />
        ) : null}

        {forgotMutation.data ? (
          <FormAlert variant="success" message={forgotMutation.data.message} />
        ) : null}

        <TextInput
          label="Work email"
          type="email"
          placeholder="owner@visioncare.in"
          error={errors.email?.message}
          {...register('email')}
        />

        <button
          type="submit"
          disabled={forgotMutation.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1e3a5f] disabled:opacity-60"
        >
          {forgotMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Mail className="h-4 w-4" />
          )}
          <span>Send reset instructions</span>
        </button>
      </form>
    </AuthShell>
  );
}
