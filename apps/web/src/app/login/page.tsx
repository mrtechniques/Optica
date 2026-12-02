'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { LoginFormInput, loginFormSchema } from '@optica/validators';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, Chrome, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { AuthShell } from '@/components/auth/auth-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import {
  ApiClientError,
  apiRequest,
  AuthResponsePayload,
  setStoredBranchId,
  setStoredOrganizationId,
} from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormInput>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', password: '' },
  });

  const googleConfigQuery = useQuery({
    queryKey: ['google-oauth-config'],
    queryFn: () =>
      apiRequest<{ enabled: boolean; clientId?: string }>('/auth/google/config', {
        organizationId: null,
        branchId: null,
      }),
  });

  const loginMutation = useMutation({
    mutationFn: (payload: LoginFormInput) =>
      apiRequest<AuthResponsePayload>('/auth/login', {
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
      } else {
        setStoredBranchId(null);
      }
      router.push('/select-organization');
    },
  });

  const onSubmit = (values: LoginFormInput) => {
    loginMutation.mutate(values);
  };

  const errorMessage =
    loginMutation.error instanceof ApiClientError
      ? loginMutation.error.message
      : loginMutation.error
        ? 'Unable to sign in. Please try again.'
        : null;

  return (
    <AuthShell
      title="Sign in to OPTICA"
      subtitle="Access your organization and authorized optical branches"
      footer={
        <div className="flex flex-col gap-2">
          <span>
            New optical business?{' '}
            <Link
              href="/register"
              className="font-medium text-[#0f2942] hover:underline"
            >
              Create an organization
            </Link>
          </span>
          <span>
            Have an invitation?{' '}
            <Link
              href="/accept-invite"
              className="font-medium text-[#0f2942] hover:underline"
            >
              Accept invitation
            </Link>
          </span>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {errorMessage ? (
          <FormAlert variant="error" message={errorMessage} />
        ) : null}

        <TextInput
          label="Work email"
          type="email"
          autoComplete="email"
          placeholder="owner@visioncare.in"
          error={errors.email?.message}
          {...register('email')}
        />

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700">Password</span>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-[#1e3a5f] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0f2942]/20 ${
              errors.password
                ? 'border-red-400 focus:border-red-500'
                : 'border-slate-300 focus:border-[#0f2942]'
            }`}
            {...register('password')}
          />
          {errors.password?.message ? (
            <p className="text-xs text-red-600">{errors.password.message}</p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={loginMutation.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1e3a5f] disabled:opacity-60"
        >
          {loginMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="h-4 w-4" />
          )}
          <span>Sign in</span>
        </button>

        {googleConfigQuery.data?.enabled ? (
          <div className="pt-2">
            <div className="relative mb-3 flex items-center justify-center">
              <span className="border-t border-slate-200 w-full" />
              <span className="bg-white px-2 text-xs text-slate-400">or</span>
              <span className="border-t border-slate-200 w-full" />
            </div>
            <Link
              href="/forgot-password"
              onClick={(e) => {
                e.preventDefault();
                const clientId = googleConfigQuery.data?.clientId;
                if (!clientId) return;
                const redirectUri = `${window.location.origin}/auth/google/callback`;
                const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('openid email profile')}`;
                window.location.href = url;
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Chrome className="h-4 w-4 text-slate-600" />
              <span>Continue with Google</span>
            </Link>
          </div>
        ) : null}
      </form>
    </AuthShell>
  );
}
