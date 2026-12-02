'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  BRANCH_TYPES,
  BranchFormInput,
  branchFormSchema,
} from '@optica/validators';
import { Loader2, Save } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { OrganizationMemberItem } from '@/lib/org-api';

interface BranchFormProps {
  defaultValues?: Partial<BranchFormInput>;
  members?: OrganizationMemberItem[];
  showManagerPicker?: boolean;
  submitLabel: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmit: (values: BranchFormInput) => void;
  onCancel: () => void;
}

export function BranchForm({
  defaultValues,
  members = [],
  showManagerPicker = true,
  submitLabel,
  isSubmitting,
  errorMessage,
  onSubmit,
  onCancel,
}: BranchFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(branchFormSchema),
    defaultValues: {
      code: defaultValues?.code ?? '',
      name: defaultValues?.name ?? '',
      branchType: defaultValues?.branchType ?? 'RETAIL_AND_CLINIC',
      contactPerson: defaultValues?.contactPerson ?? '',
      phone: defaultValues?.phone ?? '',
      email: defaultValues?.email ?? '',
      addressLine1: defaultValues?.addressLine1 ?? '',
      addressLine2: defaultValues?.addressLine2 ?? '',
      city: defaultValues?.city ?? '',
      state: defaultValues?.state ?? '',
      postalCode: defaultValues?.postalCode ?? '',
      gstin: defaultValues?.gstin ?? '',
      openingDate: defaultValues?.openingDate ?? '',
      managerId: defaultValues?.managerId ?? '',
      isHeadquarters: defaultValues?.isHeadquarters ?? false,
    },
  });

  return (
    <form
      onSubmit={handleSubmit((values) => onSubmit(values))}
      className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-6"
    >
      {errorMessage ? <FormAlert variant="error" message={errorMessage} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextInput
          label="Branch code *"
          placeholder="BLR-02"
          error={errors.code?.message}
          {...register('code')}
        />
        <TextInput
          label="Branch name *"
          placeholder="Indiranagar Flagship Clinic"
          error={errors.name?.message}
          {...register('name')}
        />

        <div className="space-y-1.5">
          <label
            htmlFor="branchType"
            className="block text-xs font-medium text-slate-700"
          >
            Branch type
          </label>
          <select
            id="branchType"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0f2942] focus:outline-none"
            {...register('branchType')}
          >
            {BRANCH_TYPES.map((type) => (
              <option key={type} value={type}>
                {type.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </div>

        <TextInput
          label="Opening date"
          type="date"
          error={errors.openingDate?.message}
          {...register('openingDate')}
        />

        <TextInput
          label="Contact person"
          placeholder="Dr. Kavya Rao"
          error={errors.contactPerson?.message}
          {...register('contactPerson')}
        />

        <TextInput
          label="Phone"
          placeholder="+91 80 4123 4567"
          error={errors.phone?.message}
          {...register('phone')}
        />

        <TextInput
          label="Branch email"
          type="email"
          placeholder="indiranagar@visioncare.in"
          error={errors.email?.message}
          {...register('email')}
        />

        <TextInput
          label="Branch GSTIN (optional)"
          placeholder="29ABCDE1234F1Z5"
          error={errors.gstin?.message}
          {...register('gstin')}
        />

        {showManagerPicker ? (
          <div className="space-y-1.5">
            <label
              htmlFor="managerId"
              className="block text-xs font-medium text-slate-700"
            >
              Branch manager (optional)
            </label>
            <select
              id="managerId"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0f2942] focus:outline-none"
              {...register('managerId')}
            >
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.firstName} {m.lastName} ({m.email})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="border-t border-slate-100 pt-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Address</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextInput
            label="Address line 1"
            placeholder="100 Feet Road, Indiranagar"
            error={errors.addressLine1?.message}
            {...register('addressLine1')}
          />
          <TextInput
            label="Address line 2"
            placeholder="Near Metro Station"
            error={errors.addressLine2?.message}
            {...register('addressLine2')}
          />
          <TextInput
            label="City"
            placeholder="Bengaluru"
            error={errors.city?.message}
            {...register('city')}
          />
          <TextInput
            label="State"
            placeholder="Karnataka"
            error={errors.state?.message}
            {...register('state')}
          />
          <TextInput
            label="PIN code"
            placeholder="560038"
            error={errors.postalCode?.message}
            {...register('postalCode')}
          />
        </div>
      </div>

      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-slate-300 text-[#0f2942]"
          {...register('isHeadquarters')}
        />
        <span>Mark as headquarters / primary flagship location</span>
      </label>

      <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          <span>{submitLabel}</span>
        </button>
      </div>
    </form>
  );
}
