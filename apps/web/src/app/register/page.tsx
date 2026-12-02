'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { RegisterFormInput, registerFormSchema } from '@optica/validators';
import { useMutation } from '@tanstack/react-query';
import { Building2, Loader2 } from 'lucide-react';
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

export default function RegisterPage() {
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormInput>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      password: '',
      organizationName: '',
      branchName: 'Headquarters',
    },
  });

  const registerMutation = useMutation({
    mutationFn: (payload: RegisterFormInput) =>
      apiRequest<AuthResponsePayload>('/auth/register', {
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
    registerMutation.error instanceof ApiClientError
      ? registerMutation.error.message
      : registerMutation.error
        ? 'Unable to complete registration.'
        : null;

  return (
    <AuthShell
      title="Create your OPTICA organization"
      subtitle="Register as an organization owner and initialize your first branch"
      footer={
        <span>
          Already have an account?{' '}
          <Link
            href="/login"
            className="font-medium text-[#0f2942] hover:underline"
          >
            Sign in
          </Link>
        </span>
      }
    >
      <form
        onSubmit={handleSubmit((values) => registerMutation.mutate(values))}
        className="space-y-4"
      >
        {errorMessage ? (
          <FormAlert variant="error" message={errorMessage} />
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextInput
            label="First name"
            placeholder="Aarav"
            error={errors.firstName?.message}
            {...register('firstName')}
          />
          <TextInput
            label="Last name"
            placeholder="Mehta"
            error={errors.lastName?.message}
            {...register('lastName')}
          />
        </div>

        <TextInput
          label="Work email"
          type="email"
          placeholder="owner@visioncare.in"
          error={errors.email?.message}
          {...register('email')}
        />

        <TextInput
          label="Phone (optional)"
          type="tel"
          placeholder="+91 98765 43210"
          error={errors.phone?.message}
          {...register('phone')}
        />

        <TextInput
          label="Organization / Business name"
          placeholder="VisionCare Opticals"
          error={errors.organizationName?.message}
          {...register('organizationName')}
        />

        <TextInput
          label="Primary branch name"
          placeholder="MG Road Flagship"
          error={errors.branchName?.message}
          {...register('branchName')}
        />

        <TextInput
          label="Password"
          type="password"
          placeholder="Min. 8 chars, upper, lower & number"
          error={errors.password?.message}
          {...register('password')}
        />

        <button
          type="submit"
          disabled={registerMutation.isPending}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#1e3a5f] disabled:opacity-60"
        >
          {registerMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Building2 className="h-4 w-4" />
          )}
          <span>Create organization</span>
        </button>
      </form>
    </AuthShell>
  );
}
