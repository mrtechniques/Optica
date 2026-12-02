'use client';

import {
  CUSTOMER_CATEGORIES,
  CUSTOMER_GENDERS,
  CUSTOMER_SOURCES,
  createCustomerSchema,
} from '@optica/validators';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import {
  customersApi,
  type DuplicateCheckResponse,
} from '@/lib/customers-api';

interface CustomerFormValues {
  firstName: string;
  lastName?: string;
  displayName?: string;
  primaryPhone?: string;
  secondaryPhone?: string;
  email?: string;
  alternativeEmail?: string;
  dateOfBirth?: string;
  gender?: (typeof CUSTOMER_GENDERS)[number] | '';
  category: (typeof CUSTOMER_CATEGORIES)[number];
  customCategoryLabel?: string;
  source?: string;
  careOfName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  district?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  initialNote?: string;
  smsTransactional: boolean;
  emailTransactional: boolean;
  whatsappTransactional: boolean;
  smsMarketing: boolean;
  emailMarketing: boolean;
  whatsappMarketing: boolean;
  consentSource?: string;
}

interface CustomerFormProps {
  mode: 'create' | 'edit';
  customerId?: string;
  defaultValues?: Partial<CustomerFormValues>;
  onSuccess: (customerId: string) => void;
  cancelHref: string;
}

export function CustomerForm({
  mode,
  customerId,
  defaultValues,
  onSuccess,
  cancelHref,
}: CustomerFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [duplicateAlert, setDuplicateAlert] =
    useState<DuplicateCheckResponse | null>(null);
  const [pendingPayload, setPendingPayload] = useState<Record<
    string,
    unknown
  > | null>(null);

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<CustomerFormValues>({
    defaultValues: {
      firstName: defaultValues?.firstName ?? '',
      lastName: defaultValues?.lastName ?? '',
      displayName: defaultValues?.displayName ?? '',
      primaryPhone: defaultValues?.primaryPhone ?? '',
      secondaryPhone: defaultValues?.secondaryPhone ?? '',
      email: defaultValues?.email ?? '',
      alternativeEmail: defaultValues?.alternativeEmail ?? '',
      dateOfBirth: defaultValues?.dateOfBirth ?? '',
      gender: defaultValues?.gender ?? '',
      category: defaultValues?.category ?? 'REGULAR',
      customCategoryLabel: defaultValues?.customCategoryLabel ?? '',
      source: defaultValues?.source ?? 'WALK_IN',
      careOfName: defaultValues?.careOfName ?? '',
      addressLine1: defaultValues?.addressLine1 ?? '',
      addressLine2: defaultValues?.addressLine2 ?? '',
      city: defaultValues?.city ?? '',
      district: defaultValues?.district ?? '',
      state: defaultValues?.state ?? '',
      postalCode: defaultValues?.postalCode ?? '',
      country: defaultValues?.country ?? 'India',
      initialNote: '',
      smsTransactional: defaultValues?.smsTransactional ?? true,
      emailTransactional: defaultValues?.emailTransactional ?? true,
      whatsappTransactional: defaultValues?.whatsappTransactional ?? true,
      smsMarketing: defaultValues?.smsMarketing ?? false,
      emailMarketing: defaultValues?.emailMarketing ?? false,
      whatsappMarketing: defaultValues?.whatsappMarketing ?? false,
      consentSource: defaultValues?.consentSource ?? '',
    },
  });

  const watchedCategory = useWatch({ control, name: 'category' });

  const buildApiPayload = (values: CustomerFormValues) => {
    const hasAddress =
      mode === 'create' &&
      Boolean(values.addressLine1?.trim()) &&
      Boolean(values.city?.trim());

    const payload = {
      firstName: values.firstName.trim(),
      lastName: values.lastName?.trim() || undefined,
      displayName: values.displayName?.trim() || undefined,
      primaryPhone: values.primaryPhone?.trim() || undefined,
      secondaryPhone: values.secondaryPhone?.trim() || undefined,
      email: values.email?.trim() || undefined,
      alternativeEmail: values.alternativeEmail?.trim() || undefined,
      dateOfBirth: values.dateOfBirth?.trim() || undefined,
      gender: values.gender || undefined,
      category: values.category,
      customCategoryLabel: values.customCategoryLabel?.trim() || undefined,
      source: values.source?.trim() || undefined,
      careOfName: values.careOfName?.trim() || undefined,
      ...(hasAddress
        ? {
            address: {
              addressType: 'HOME',
              addressLine1: values.addressLine1!.trim(),
              addressLine2: values.addressLine2?.trim() || undefined,
              city: values.city!.trim(),
              district: values.district?.trim() || undefined,
              state: values.state?.trim() || undefined,
              postalCode: values.postalCode?.trim() || undefined,
              country: values.country?.trim() || 'India',
              isDefault: true,
            },
          }
        : {}),
      ...(mode === 'create'
        ? {
            initialNote: values.initialNote?.trim() || undefined,
            consents: {
              smsTransactional: values.smsTransactional,
              emailTransactional: values.emailTransactional,
              whatsappTransactional: values.whatsappTransactional,
              smsMarketing: values.smsMarketing,
              emailMarketing: values.emailMarketing,
              whatsappMarketing: values.whatsappMarketing,
              consentSource:
                values.consentSource?.trim() || 'REGISTRATION_FORM',
            },
          }
        : {}),
    };

    return payload;
  };

  const commitSubmit = async (
    payload: Record<string, unknown>,
    confirmDuplicate = false,
  ) => {
    setSubmitting(true);
    setServerError(null);
    try {
      if (mode === 'create') {
        const created = await customersApi.createCustomer({
          ...payload,
          confirmDuplicate,
        });
        onSuccess(created.id);
      } else if (customerId) {
        const updated = await customersApi.updateCustomer(customerId, payload);
        onSuccess(updated.id);
      }
    } catch (err) {
      setServerError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save customer profile.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onSubmit = async (values: CustomerFormValues) => {
    setServerError(null);
    setDuplicateAlert(null);

    const payload = buildApiPayload(values);
    const parsed = createCustomerSchema.safeParse(payload);
    if (!parsed.success) {
      setServerError(
        parsed.error.issues[0]?.message ?? 'Check form fields and try again.',
      );
      return;
    }

    if (mode === 'create') {
      setSubmitting(true);
      try {
        const dup = await customersApi.checkDuplicates({
          firstName: values.firstName,
          lastName: values.lastName,
          primaryPhone: values.primaryPhone,
          secondaryPhone: values.secondaryPhone,
          email: values.email,
          alternativeEmail: values.alternativeEmail,
        });

        if (dup.hasDuplicates && dup.hasExactContactMatch) {
          setDuplicateAlert(dup);
          setPendingPayload(payload);
          setSubmitting(false);
          return;
        }
      } catch (err) {
        setServerError(
          err instanceof ApiClientError
            ? err.message
            : 'Duplicate check failed.',
        );
        setSubmitting(false);
        return;
      }
    }

    await commitSubmit(payload, false);
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {serverError ? <FormAlert variant="error" message={serverError} /> : null}

      {duplicateAlert ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-amber-950">
                Potential Duplicate Customer Found
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Existing organization customer(s) share matching phone or email
                details. Family members may legitimately share a phone number—you
                can open the existing profile or continue registering a separate
                customer.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {duplicateAlert.matches.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white px-4 py-2.5 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {m.displayName}{' '}
                    <span className="font-mono text-slate-500">
                      ({m.customerNumber})
                    </span>
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    Phone: {m.primaryPhone || '—'} · Email: {m.email || '—'} ·{' '}
                    Match: {m.matchReasons.join(', ')}
                  </div>
                </div>
                <Link
                  href={`/organization/customers/${m.id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
                >
                  Open Existing
                </Link>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={submitting || !pendingPayload}
              onClick={() =>
                pendingPayload && commitSubmit(pendingPayload, true)
              }
              className="rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
            >
              {submitting
                ? 'Creating...'
                : 'Continue Creating Separate Customer'}
            </button>
            <button
              type="button"
              onClick={() => {
                setDuplicateAlert(null);
                setPendingPayload(null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel & Review Form
            </button>
          </div>
        </div>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Personal & Categorization Details
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Organization-wide identity shared cleanly across all active
            branches.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <TextInput
            label="First Name *"
            placeholder="e.g. Mohammed"
            error={errors.firstName?.message}
            {...register('firstName', { required: 'First name is required' })}
          />
          <TextInput
            label="Last Name"
            placeholder="e.g. Sheikh"
            error={errors.lastName?.message}
            {...register('lastName')}
          />
          <TextInput
            label="Display Name (Optional)"
            placeholder="Defaults to First + Last Name"
            error={errors.displayName?.message}
            {...register('displayName')}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Category
            </label>
            <select
              {...register('category')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {CUSTOMER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {watchedCategory === 'REGULAR' || watchedCategory === 'CORPORATE' ? (
            <TextInput
              label="Custom Label (Optional)"
              placeholder="e.g. Corporate Partner"
              {...register('customCategoryLabel')}
            />
          ) : (
            <TextInput
              label="Custom Label (Optional)"
              placeholder="Optional sub-category"
              {...register('customCategoryLabel')}
            />
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Customer Source
            </label>
            <select
              {...register('source')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {CUSTOMER_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Gender
            </label>
            <select
              {...register('gender')}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">Not specified</option>
              {CUSTOMER_GENDERS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TextInput
            label="Date of Birth"
            type="date"
            {...register('dateOfBirth')}
          />
          <TextInput
            label="C/O Name (Optional)"
            placeholder="e.g. C/O Mohammed Sheikh (does not grant legal guardianship)"
            {...register('careOfName')}
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Contact Details
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Email is optional. Duplicate phone numbers trigger a family-aware
            confirmation warning rather than a hard block.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TextInput
            label="Primary Phone"
            placeholder="+91 9876543210"
            {...register('primaryPhone')}
          />
          <TextInput
            label="Secondary Phone"
            placeholder="Optional alternate phone"
            {...register('secondaryPhone')}
          />
          <TextInput
            label="Email Address"
            type="email"
            placeholder="customer@example.com"
            {...register('email')}
          />
          <TextInput
            label="Alternative Email"
            type="email"
            placeholder="Optional alternate email"
            {...register('alternativeEmail')}
          />
        </div>
      </div>

      {mode === 'create' ? (
        <>
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Primary Address (Optional)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Additional addresses can be added or updated individually on the
                customer profile.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <TextInput
                label="Address Line 1"
                placeholder="Street / Building / Locality"
                {...register('addressLine1')}
              />
              <TextInput
                label="Address Line 2"
                placeholder="Landmark / Apartment"
                {...register('addressLine2')}
              />
              <TextInput
                label="City"
                placeholder="e.g. Mangalore"
                {...register('city')}
              />
              <TextInput
                label="District"
                placeholder="e.g. Dakshina Kannada"
                {...register('district')}
              />
              <TextInput
                label="State"
                placeholder="e.g. Karnataka"
                {...register('state')}
              />
              <TextInput
                label="PIN / Postal Code"
                placeholder="6-digit Indian PIN code"
                {...register('postalCode')}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#0f2942]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Communication Preferences & Consent
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Transactional alerts are separate from promotional marketing.
              Marketing opt-ins remain unchecked unless explicitly consented by
              the customer.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1 text-xs">
              <div className="space-y-2 rounded-lg border border-slate-200 p-4 bg-slate-50/50">
                <div className="font-semibold text-slate-800">
                  Transactional Service Messages
                </div>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" {...register('smsTransactional')} />
                  <span>SMS transactional updates (order ready, bill)</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" {...register('emailTransactional')} />
                  <span>Email transactional receipts</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    {...register('whatsappTransactional')}
                  />
                  <span>WhatsApp transactional updates</span>
                </label>
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 p-4 bg-slate-50/50">
                <div className="font-semibold text-slate-800">
                  Promotional Marketing Consent (Explicit Opt-In Only)
                </div>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" {...register('smsMarketing')} />
                  <span>SMS promotional offers</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" {...register('emailMarketing')} />
                  <span>Email newsletters & campaigns</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700">
                  <input type="checkbox" {...register('whatsappMarketing')} />
                  <span>WhatsApp promotional messages</span>
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Initial Internal CRM Note (Optional)
              </label>
              <textarea
                rows={3}
                {...register('initialNote')}
                placeholder="Internal staff note (never exposed in customer-facing exports)..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f2942] focus:outline-none"
              />
            </div>
          </div>
        </>
      ) : null}

      <div className="flex items-center justify-end gap-3">
        <Link
          href={cancelHref}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-5 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
        >
          {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {mode === 'create' ? 'Register Customer' : 'Save Customer Changes'}
        </button>
      </div>
    </form>
  );
}
