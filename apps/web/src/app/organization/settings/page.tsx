'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import {
  ORGANIZATION_BUSINESS_TYPES,
  ORGANIZATION_STATUSES,
  UpdateOrganizationInput,
  updateOrganizationSchema,
} from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Save } from 'lucide-react';
import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';

export default function OrganizationSettingsPage() {
  const queryClient = useQueryClient();

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const orgQuery = useQuery({
    queryKey: ['organization-current'],
    queryFn: orgApi.getCurrentOrganization,
  });

  const branchesQuery = useQuery({
    queryKey: ['organization-branches'],
    queryFn: orgApi.getOrganizationBranches,
  });

  const ctx = ctxQuery.data;
  const canEdit = Boolean(
    ctx?.isOwner ||
      ctx?.isSuperAdmin ||
      ctx?.permissions.includes(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE),
  );

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(updateOrganizationSchema),
    defaultValues: {
      name: '',
      legalName: '',
      code: '',
      businessType: '',
      contactEmail: '',
      contactPhone: '',
      website: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      postalCode: '',
      countryCode: 'IN',
      currencyCode: 'INR',
      timezone: 'Asia/Kolkata',
      financialYearStartMonth: 4,
      isGstRegistered: false,
      gstin: '',
      pan: '',
      registrationNumber: '',
      logoUrl: '',
      defaultBranchId: '',
      allowPoSelfApproval: false,
      status: 'ACTIVE',
    },
  });

  const isGstRegistered = useWatch({ control, name: 'isGstRegistered' });

  useEffect(() => {
    if (!orgQuery.data) return;
    const org = orgQuery.data.organization;
    reset({
      name: org.name,
      legalName: org.legalName ?? '',
      code: org.code ?? '',
      businessType: org.businessType ?? '',
      contactEmail: org.contactEmail ?? '',
      contactPhone: org.contactPhone ?? '',
      website: org.website ?? '',
      addressLine1: org.addressLine1 ?? '',
      addressLine2: org.addressLine2 ?? '',
      city: org.city ?? '',
      state: org.state ?? '',
      postalCode: org.postalCode ?? '',
      countryCode: org.countryCode,
      currencyCode: org.currencyCode,
      timezone: org.timezone,
      financialYearStartMonth: org.financialYearStartMonth,
      isGstRegistered: org.isGstRegistered,
      gstin: org.gstin ?? '',
      pan: org.pan ?? '',
      registrationNumber: org.registrationNumber ?? '',
      logoUrl: org.logoUrl ?? '',
      defaultBranchId: org.defaultBranchId ?? '',
      allowPoSelfApproval: Boolean(org.allowPoSelfApproval),
      status:
        org.status === 'INACTIVE' || org.status === 'SUSPENDED'
          ? org.status
          : 'ACTIVE',
    });
  }, [orgQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: (values: UpdateOrganizationInput) =>
      orgApi.updateCurrentOrganization({
        ...values,
        legalName: values.legalName ?? null,
        code: values.code ?? null,
        businessType: values.businessType ?? null,
        contactEmail: values.contactEmail ?? null,
        contactPhone: values.contactPhone ?? null,
        website: values.website ?? null,
        addressLine1: values.addressLine1 ?? null,
        addressLine2: values.addressLine2 ?? null,
        city: values.city ?? null,
        state: values.state ?? null,
        postalCode: values.postalCode ?? null,
        gstin: values.isGstRegistered ? (values.gstin ?? null) : null,
        pan: values.pan ?? null,
        registrationNumber: values.registrationNumber ?? null,
        logoUrl: values.logoUrl ?? null,
        defaultBranchId: values.defaultBranchId ?? null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['organization-current'] });
      await queryClient.invalidateQueries({ queryKey: ['tenant-context'] });
      await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
    },
  });

  const activeBranches = (branchesQuery.data?.branches ?? []).filter(
    (b) => b.isActive,
  );

  const errorMessage =
    updateMutation.error instanceof ApiClientError
      ? updateMutation.error.message
      : updateMutation.error
        ? 'Failed to update organization settings.'
        : null;

  return (
    <WorkspaceShell
      title="Organization Settings"
      subtitle="Manage business profile, GST / legal registration, regional defaults, and default branch"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Settings' },
      ]}
    >
      {orgQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : (
        <form
          onSubmit={handleSubmit((values) => updateMutation.mutate(values))}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
        >
          {!canEdit ? (
            <FormAlert
              variant="error"
              message="Read-only view: only organization owners may update organization settings."
            />
          ) : null}

          {errorMessage ? <FormAlert variant="error" message={errorMessage} /> : null}
          {updateMutation.isSuccess ? (
            <FormAlert
              variant="success"
              message="Organization settings updated and recorded in audit log."
            />
          ) : null}

          <div className="space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              General Information
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextInput
                label="Business display name *"
                disabled={!canEdit}
                error={errors.name?.message}
                {...register('name')}
              />
              <TextInput
                label="Organization legal name"
                disabled={!canEdit}
                error={errors.legalName?.message}
                {...register('legalName')}
              />
              <TextInput
                label="Organization code"
                placeholder="VC-BLR"
                disabled={!canEdit}
                error={errors.code?.message}
                {...register('code')}
              />
              <div className="space-y-1.5">
                <label
                  htmlFor="businessType"
                  className="block text-xs font-medium text-slate-700"
                >
                  Business type
                </label>
                <select
                  id="businessType"
                  disabled={!canEdit}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                  {...register('businessType')}
                >
                  <option value="">Select type</option>
                  {ORGANIZATION_BUSINESS_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <TextInput
                label="Contact email"
                type="email"
                disabled={!canEdit}
                error={errors.contactEmail?.message}
                {...register('contactEmail')}
              />
              <TextInput
                label="Contact phone"
                disabled={!canEdit}
                error={errors.contactPhone?.message}
                {...register('contactPhone')}
              />
              <TextInput
                label="Website"
                placeholder="https://visioncare.in"
                disabled={!canEdit}
                error={errors.website?.message}
                {...register('website')}
              />
              <TextInput
                label="Logo URL"
                placeholder="https://cdn.example.com/logo.png"
                disabled={!canEdit}
                error={errors.logoUrl?.message}
                {...register('logoUrl')}
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
                {...register('allowPoSelfApproval')}
              />
              <span>
                Allow purchase order self-approval by the creating user
              </span>
            </label>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Business Address
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextInput
                label="Address line 1"
                disabled={!canEdit}
                error={errors.addressLine1?.message}
                {...register('addressLine1')}
              />
              <TextInput
                label="Address line 2"
                disabled={!canEdit}
                error={errors.addressLine2?.message}
                {...register('addressLine2')}
              />
              <TextInput
                label="City"
                disabled={!canEdit}
                error={errors.city?.message}
                {...register('city')}
              />
              <TextInput
                label="State"
                disabled={!canEdit}
                error={errors.state?.message}
                {...register('state')}
              />
              <TextInput
                label="PIN code"
                disabled={!canEdit}
                error={errors.postalCode?.message}
                {...register('postalCode')}
              />
              <TextInput
                label="Country code"
                disabled={!canEdit}
                error={errors.countryCode?.message}
                {...register('countryCode')}
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
                {...register('allowPoSelfApproval')}
              />
              <span>
                Allow purchase order self-approval by the creating user
              </span>
            </label>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Tax, Legal &amp; Financial Settings
            </h2>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-slate-300 text-[#0f2942]"
                {...register('isGstRegistered')}
              />
              <span>
                This business is GST registered (leave unchecked for non-GST optical businesses)
              </span>
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextInput
                label={isGstRegistered ? 'GSTIN *' : 'GSTIN (not required)'}
                placeholder="29ABCDE1234F1Z5"
                disabled={!canEdit || !isGstRegistered}
                error={errors.gstin?.message}
                {...register('gstin')}
              />
              <TextInput
                label="PAN (optional)"
                placeholder="ABCDE1234F"
                disabled={!canEdit}
                error={errors.pan?.message}
                {...register('pan')}
              />
              <TextInput
                label="Business registration details"
                placeholder="CIN / Udyam / Shop & Establishment"
                disabled={!canEdit}
                error={errors.registrationNumber?.message}
                {...register('registrationNumber')}
              />
              <TextInput
                label="Financial year start month (1-12)"
                type="number"
                disabled={!canEdit}
                error={errors.financialYearStartMonth?.message}
                {...register('financialYearStartMonth')}
              />
              <TextInput
                label="Currency code"
                disabled={!canEdit}
                error={errors.currencyCode?.message}
                {...register('currencyCode')}
              />
              <TextInput
                label="Time zone"
                disabled={!canEdit}
                error={errors.timezone?.message}
                {...register('timezone')}
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
                {...register('allowPoSelfApproval')}
              />
              <span>
                Allow purchase order self-approval by the creating user
              </span>
            </label>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Operational Defaults
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="defaultBranchId"
                  className="block text-xs font-medium text-slate-700"
                >
                  Default branch
                </label>
                <select
                  id="defaultBranchId"
                  disabled={!canEdit}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                  {...register('defaultBranchId')}
                >
                  <option value="">None</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="status"
                  className="block text-xs font-medium text-slate-700"
                >
                  Organization status
                </label>
                <select
                  id="status"
                  disabled={!canEdit}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
                  {...register('status')}
                >
                  {ORGANIZATION_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 pt-2">
              <input
                type="checkbox"
                disabled={!canEdit}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
                {...register('allowPoSelfApproval')}
              />
              <span>
                Allow purchase order self-approval by the creating user
              </span>
            </label>
          </div>

          {canEdit ? (
            <div className="flex justify-end border-t border-slate-100 pt-5">
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
              >
                {updateMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Save organization settings</span>
              </button>
            </div>
          ) : null}
        </form>
      )}
    </WorkspaceShell>
  );
}
