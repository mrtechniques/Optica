'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { CUSTOMER_ADDRESS_TYPES, CUSTOMER_CONTACT_TYPES } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  Edit,
  GitMerge,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { FamilyMembersPanel } from '@/components/customers/family-members-panel';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { customersApi } from '@/lib/customers-api';
import { orgApi } from '@/lib/org-api';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'family', label: 'Family Members & C/O' },
  { id: 'contacts', label: 'Contact Details' },
  { id: 'addresses', label: 'Addresses' },
  { id: 'activity', label: 'Activity' },
  { id: 'notes', label: 'Notes' },
  { id: 'tags', label: 'Tags' },
  { id: 'consents', label: 'Communication Preferences' },
  { id: 'related', label: 'Related Records' },
] as const;

type TabId = (typeof TABS)[number]['id'];

function CustomerDetailContent() {
  const params = useParams<{ customerId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const customerId = params.customerId;

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Contacts form state
  const [contactType, setContactType] = useState<'PHONE' | 'EMAIL' | 'WHATSAPP'>('PHONE');
  const [contactLabel, setContactLabel] = useState('');
  const [contactValue, setContactValue] = useState('');

  // Address form state
  const [addressType, setAddressType] = useState<'HOME' | 'OFFICE' | 'OTHER'>('HOME');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [isDefaultAddr, setIsDefaultAddr] = useState(false);

  // Activity filter & visit state
  const [activityBranchId, setActivityBranchId] = useState('');
  const [visitTitle, setVisitTitle] = useState('');
  const [visitSummary, setVisitSummary] = useState('');

  // Note state
  const [noteContent, setNoteContent] = useState('');
  const [noteInternal, setNoteInternal] = useState(true);

  // Tag assignment state
  const [selectedTagId, setSelectedTagId] = useState('');
  const [newTagName, setNewTagName] = useState('');

  // Consent draft overrides (null until edited by user)
  const [consentDraft, setConsentDraft] = useState<{
    smsTransactional?: boolean;
    emailTransactional?: boolean;
    whatsappTransactional?: boolean;
    smsMarketing?: boolean;
    emailMarketing?: boolean;
    whatsappMarketing?: boolean;
    consentSource?: string;
  } | null>(null);
  const [consentReason, setConsentReason] = useState('');

  // Merge state
  const [showMergeBox, setShowMergeBox] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeReason, setMergeReason] = useState('');

  const contextQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const customerQuery = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: () => customersApi.getCustomer(customerId),
    enabled: Boolean(customerId),
  });

  const activityQuery = useQuery({
    queryKey: ['customer-activity', customerId, activityBranchId],
    queryFn: () =>
      customersApi.listActivity(customerId, {
        branchId: activityBranchId || undefined,
      }),
    enabled: Boolean(customerId) && activeTab === 'activity',
  });

  const orgTagsQuery = useQuery({
    queryKey: ['customer-tags'],
    queryFn: customersApi.listTags,
    enabled: activeTab === 'tags',
  });

  const mergePreviewQuery = useQuery({
    queryKey: ['customer-merge-preview', customerId, mergeSourceId],
    queryFn: () => customersApi.previewMerge(customerId, mergeSourceId),
    enabled: showMergeBox && Boolean(mergeSourceId) && mergeSourceId.length >= 32,
    retry: false,
  });

  const customer = customerQuery.data;

  const smsTrans =
    consentDraft?.smsTransactional ??
    customer?.consent?.smsTransactional ??
    true;
  const emailTrans =
    consentDraft?.emailTransactional ??
    customer?.consent?.emailTransactional ??
    true;
  const waTrans =
    consentDraft?.whatsappTransactional ??
    customer?.consent?.whatsappTransactional ??
    true;
  const smsMkt =
    consentDraft?.smsMarketing ?? customer?.consent?.smsMarketing ?? false;
  const emailMkt =
    consentDraft?.emailMarketing ??
    customer?.consent?.emailMarketing ??
    false;
  const waMkt =
    consentDraft?.whatsappMarketing ??
    customer?.consent?.whatsappMarketing ??
    false;
  const consentSource =
    consentDraft?.consentSource ??
    customer?.consent?.consentSource ??
    'IN_STORE_UPDATE';

  const ctx = contextQuery.data;
  const perms = new Set(ctx?.permissions ?? []);
  const canCreate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_CREATE);
  const canUpdate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_UPDATE);
  const canDeactivate =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_DEACTIVATE);
  const canNotes =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_ADD_NOTES);
  const canTags =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_TAGS);
  const canConsents =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_MANAGE_CONSENTS);
  const canMerge =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    perms.has(OPTICA_PERMISSIONS.CUSTOMERS_MERGE);

  const refreshCustomer = async (msg: string) => {
    setErrorMsg(null);
    setFeedback(msg);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['customer-detail', customerId] }),
      queryClient.invalidateQueries({ queryKey: ['customer-activity', customerId] }),
    ]);
  };

  const handleErr = (err: unknown, fallback: string) => {
    setFeedback(null);
    setErrorMsg(err instanceof ApiClientError ? err.message : fallback);
  };

  const statusMutation = useMutation({
    mutationFn: (nextStatus: 'ACTIVE' | 'INACTIVE') =>
      customersApi.updateStatus(customerId, {
        status: nextStatus,
        reason: `Status updated via CRM profile`,
      }),
    onSuccess: (res) => refreshCustomer(`Customer status updated to ${res.status}.`),
    onError: (e) => handleErr(e, 'Failed to update status.'),
  });

  const addContactMutation = useMutation({
    mutationFn: () =>
      customersApi.addContact(customerId, {
        contactType,
        label: contactLabel.trim() || undefined,
        value: contactValue.trim(),
      }),
    onSuccess: () => {
      setContactLabel('');
      setContactValue('');
      return refreshCustomer('Contact method added.');
    },
    onError: (e) => handleErr(e, 'Failed to add contact.'),
  });

  const deleteContactMutation = useMutation({
    mutationFn: (contactId: string) =>
      customersApi.deleteContact(customerId, contactId),
    onSuccess: () => refreshCustomer('Contact removed.'),
    onError: (e) => handleErr(e, 'Failed to remove contact.'),
  });

  const addAddressMutation = useMutation({
    mutationFn: () =>
      customersApi.addAddress(customerId, {
        addressType,
        addressLine1: addressLine1.trim(),
        city: city.trim(),
        state: stateVal.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        country: 'India',
        isDefault: isDefaultAddr,
      }),
    onSuccess: () => {
      setAddressLine1('');
      setCity('');
      setStateVal('');
      setPostalCode('');
      setIsDefaultAddr(false);
      return refreshCustomer('Address added.');
    },
    onError: (e) => handleErr(e, 'Failed to add address.'),
  });

  const setDefaultAddressMutation = useMutation({
    mutationFn: (addressId: string) =>
      customersApi.updateAddress(customerId, addressId, { isDefault: true }),
    onSuccess: () => refreshCustomer('Default address updated.'),
    onError: (e) => handleErr(e, 'Failed to update default address.'),
  });

  const deleteAddressMutation = useMutation({
    mutationFn: (addressId: string) =>
      customersApi.deleteAddress(customerId, addressId),
    onSuccess: () => refreshCustomer('Address removed.'),
    onError: (e) => handleErr(e, 'Failed to remove address.'),
  });

  const visitMutation = useMutation({
    mutationFn: () =>
      customersApi.recordInteraction(customerId, {
        eventType: 'BRANCH_VISIT',
        title: visitTitle.trim(),
        summary: visitSummary.trim() || undefined,
      }),
    onSuccess: () => {
      setVisitTitle('');
      setVisitSummary('');
      return refreshCustomer('Branch interaction recorded.');
    },
    onError: (e) => handleErr(e, 'Failed to record branch interaction.'),
  });

  const noteMutation = useMutation({
    mutationFn: () =>
      customersApi.addNote(customerId, {
        content: noteContent.trim(),
        isInternal: noteInternal,
      }),
    onSuccess: () => {
      setNoteContent('');
      return refreshCustomer('Note saved.');
    },
    onError: (e) => handleErr(e, 'Failed to add note.'),
  });

  const assignTagMutation = useMutation({
    mutationFn: () =>
      customersApi.assignTag(customerId, {
        ...(selectedTagId ? { tagId: selectedTagId } : { name: newTagName.trim() }),
      }),
    onSuccess: () => {
      setSelectedTagId('');
      setNewTagName('');
      return refreshCustomer('Tag assigned.');
    },
    onError: (e) => handleErr(e, 'Failed to assign tag.'),
  });

  const removeTagMutation = useMutation({
    mutationFn: (tagId: string) => customersApi.removeTag(customerId, tagId),
    onSuccess: () => refreshCustomer('Tag removed.'),
    onError: (e) => handleErr(e, 'Failed to remove tag.'),
  });

  const consentMutation = useMutation({
    mutationFn: () =>
      customersApi.updateConsents(customerId, {
        smsTransactional: smsTrans,
        emailTransactional: emailTrans,
        whatsappTransactional: waTrans,
        smsMarketing: smsMkt,
        emailMarketing: emailMkt,
        whatsappMarketing: waMkt,
        consentSource: consentSource.trim() || 'STAFF_UPDATE',
        reason: consentReason.trim() || undefined,
      }),
    onSuccess: () => {
      setConsentDraft(null);
      setConsentReason('');
      return refreshCustomer('Communication consent preferences saved.');
    },
    onError: (e) => handleErr(e, 'Failed to update consents.'),
  });

  const mergeMutation = useMutation({
    mutationFn: () =>
      customersApi.mergeCustomers(customerId, {
        sourceCustomerId: mergeSourceId.trim(),
        confirm: true,
        reason: mergeReason.trim() || 'Duplicate customer consolidated',
      }),
    onSuccess: async () => {
      setShowMergeBox(false);
      setMergeSourceId('');
      setMergeReason('');
      await refreshCustomer('Duplicate customer safely merged.');
    },
    onError: (e) => handleErr(e, 'Merge failed.'),
  });

  return (
    <WorkspaceShell
      title={customer ? customer.displayName : 'Customer Profile'}
      subtitle={
        customer
          ? `${customer.customerNumber} · ${customer.category} · ${customer.status}`
          : undefined
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Customers', href: '/organization/customers' },
        { label: customer?.customerNumber ?? 'Profile' },
      ]}
      actions={
        customer ? (
          <div className="flex flex-wrap items-center gap-2">
            {canUpdate && customer.status !== 'MERGED' ? (
              <Link
                href={`/organization/customers/${customer.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Edit className="h-3.5 w-3.5" />
                Edit Profile
              </Link>
            ) : null}
            {canMerge && customer.status !== 'MERGED' ? (
              <button
                type="button"
                onClick={() => setShowMergeBox((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <GitMerge className="h-3.5 w-3.5" />
                Merge Duplicate
              </button>
            ) : null}
            {canDeactivate && customer.status !== 'MERGED' ? (
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() =>
                  statusMutation.mutate(
                    customer.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                  )
                }
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  customer.status === 'ACTIVE'
                    ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                    : 'bg-emerald-700 text-white hover:bg-emerald-800'
                }`}
              >
                {customer.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
              </button>
            ) : null}
          </div>
        ) : null
      }
    >
      {customerQuery.isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
          Loading customer profile...
        </div>
      ) : customerQuery.error || !customer ? (
        <FormAlert
          variant="error"
          message={
            customerQuery.error instanceof ApiClientError
              ? customerQuery.error.message
              : 'Customer not found.'
          }
        />
      ) : (
        <div className="space-y-5">
          {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}
          {feedback ? (
            <FormAlert variant="success" message={feedback} />
          ) : null}

          {customer.status === 'MERGED' && customer.mergedIntoCustomer ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-center justify-between gap-3">
              <span>
                This customer record was merged into{' '}
                <strong>
                  {customer.mergedIntoCustomer.displayName} (
                  {customer.mergedIntoCustomer.customerNumber})
                </strong>
                . Historical records are preserved safely.
              </span>
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/organization/customers/${customer.mergedIntoCustomer!.id}`,
                  )
                }
                className="rounded border border-amber-400 bg-white px-3 py-1 font-medium"
              >
                Open Surviving Profile
              </button>
            </div>
          ) : null}

          {showMergeBox ? (
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Safe Customer Merge (Keep {customer.customerNumber})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMergeBox(false)}
                  className="text-xs text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Enter the duplicate source customer UUID to preview differences.
                The source profile will be preserved as MERGED, never deleted.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <TextInput
                  label="Duplicate Source Customer UUID"
                  placeholder="Paste UUID of duplicate customer"
                  value={mergeSourceId}
                  onChange={(e) => setMergeSourceId(e.target.value)}
                />
                <TextInput
                  label="Merge Reason"
                  placeholder="e.g. Same individual registered twice"
                  value={mergeReason}
                  onChange={(e) => setMergeReason(e.target.value)}
                />
              </div>

              {mergePreviewQuery.data ? (
                <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-xs">
                  <div className="font-semibold text-slate-900">
                    Comparing Survivor ({mergePreviewQuery.data.surviving.customerNumber}) vs Source (
                    {mergePreviewQuery.data.source.customerNumber} —{' '}
                    {mergePreviewQuery.data.source.displayName})
                  </div>
                  <div className="text-slate-600">
                    Conflicting fields:{' '}
                    {mergePreviewQuery.data.conflicts.length === 0
                      ? 'None'
                      : mergePreviewQuery.data.conflicts
                          .map(
                            (c) =>
                              `${c.field}: "${String(c.survivingValue ?? '—')}" vs "${String(c.sourceValue ?? '—')}"`,
                          )
                          .join(' · ')}
                  </div>
                  <button
                    type="button"
                    disabled={mergeMutation.isPending}
                    onClick={() => mergeMutation.mutate()}
                    className="rounded-lg bg-[#0f2942] px-4 py-2 font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                  >
                    {mergeMutation.isPending
                      ? 'Merging...'
                      : 'Confirm Transactional Merge'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-1 border-b border-slate-200">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-4 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                  activeTab === t.id
                    ? 'border-[#0f2942] text-[#0f2942]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {activeTab === 'overview' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Customer Profile Overview
                </h2>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-500">Customer Number</dt>
                    <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                      {customer.customerNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Display Name</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {customer.displayName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Primary Phone</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {customer.primaryPhone || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Email</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {customer.email || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Category & Source</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {customer.category} · {customer.source || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Origin Branch</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {customer.createdBranch
                        ? `${customer.createdBranch.name} (${customer.createdBranch.code})`
                        : 'Organization-wide'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Account Role & C/O Name</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {customer.accountRole === 'PRIMARY_ACCOUNT_HOLDER'
                        ? 'Primary Account Holder'
                        : customer.accountRole === 'FAMILY_MEMBER'
                          ? 'Linked Family Member'
                          : 'Independent Customer'}{' '}
                      {customer.careOfName ? `· C/O ${customer.careOfName}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Date of Birth / Gender</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {customer.dateOfBirth
                        ? new Date(customer.dateOfBirth).toLocaleDateString()
                        : '—'}{' '}
                      · {customer.gender || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Created / Last Updated</dt>
                    <dd className="text-slate-900 mt-0.5">
                      {new Date(customer.createdAt).toLocaleString()} /{' '}
                      {new Date(customer.updatedAt).toLocaleString()}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-xs">
                <h2 className="text-sm font-semibold text-slate-900">
                  CRM Summary
                </h2>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Tags</span>
                    <span className="font-semibold text-slate-900">
                      {customer.tags.length}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Addresses</span>
                    <span className="font-semibold text-slate-900">
                      {customer.addresses.length}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Marketing Consent</span>
                    <span className="font-semibold text-slate-900">
                      {customer.consent?.marketingConsentStatus ?? 'NOT_GIVEN'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Last Interaction</span>
                    <span className="font-semibold text-slate-900">
                      {customer.lastInteractionAt
                        ? new Date(customer.lastInteractionAt).toLocaleDateString()
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {activeTab === 'family' ? (
            <FamilyMembersPanel
              customer={customer}
              canUpdate={canUpdate}
              canCreate={canCreate}
              onSuccess={refreshCustomer}
              onError={handleErr}
            />
          ) : null}

          {activeTab === 'contacts' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Primary & Additional Contact Methods
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="text-slate-500 flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5" /> Primary Phone
                    </div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {customer.primaryPhone || 'Not provided'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="text-slate-500 flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5" /> Secondary Phone
                    </div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {customer.secondaryPhone || 'Not provided'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="text-slate-500 flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5" /> Primary Email
                    </div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {customer.email || 'Not provided'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <div className="text-slate-500 flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5" /> Alternative Email
                    </div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {customer.alternativeEmail || 'Not provided'}
                    </div>
                  </div>
                </div>

                <div className="pt-2 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-700">
                    Additional Contact Entries
                  </h3>
                  {customer.contacts.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No additional contact entries recorded.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {customer.contacts.map((ct) => (
                        <div
                          key={ct.id}
                          className="flex items-center justify-between px-4 py-2.5 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-slate-900">
                              {ct.contactType}
                            </span>
                            {ct.label ? (
                              <span className="text-slate-500">
                                {' '}
                                ({ct.label})
                              </span>
                            ) : null}
                            : {ct.value}
                          </div>
                          {canUpdate ? (
                            <button
                              type="button"
                              onClick={() => deleteContactMutation.mutate(ct.id)}
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {canUpdate ? (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Add Contact Method
                  </h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Type
                    </label>
                    <select
                      value={contactType}
                      onChange={(e) =>
                        setContactType(
                          e.target.value as 'PHONE' | 'EMAIL' | 'WHATSAPP',
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {CUSTOMER_CONTACT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <TextInput
                    label="Label (Optional)"
                    placeholder="e.g. Guardian, Work"
                    value={contactLabel}
                    onChange={(e) => setContactLabel(e.target.value)}
                  />
                  <TextInput
                    label="Value *"
                    placeholder="Phone or email"
                    value={contactValue}
                    onChange={(e) => setContactValue(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={
                      addContactMutation.isPending || !contactValue.trim()
                    }
                    onClick={() => addContactMutation.mutate()}
                    className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                  >
                    Add Contact
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'addresses' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 space-y-3">
                {customer.addresses.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                    <MapPin className="h-6 w-6 text-slate-300 mx-auto mb-2" />
                    No addresses saved for this customer.
                  </div>
                ) : (
                  customer.addresses.map((addr) => (
                    <div
                      key={addr.id}
                      className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-start justify-between gap-4 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {addr.addressType}
                          </span>
                          {addr.isDefault ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Default
                            </span>
                          ) : null}
                        </div>
                        <p className="text-slate-700 mt-1">
                          {addr.addressLine1}
                          {addr.addressLine2 ? `, ${addr.addressLine2}` : ''}
                        </p>
                        <p className="text-slate-600">
                          {addr.city}
                          {addr.state ? `, ${addr.state}` : ''}
                          {addr.postalCode ? ` - ${addr.postalCode}` : ''} ·{' '}
                          {addr.country}
                        </p>
                      </div>
                      {canUpdate ? (
                        <div className="flex items-center gap-2">
                          {!addr.isDefault ? (
                            <button
                              type="button"
                              onClick={() =>
                                setDefaultAddressMutation.mutate(addr.id)
                              }
                              className="rounded border border-slate-300 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                            >
                              Set Default
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => deleteAddressMutation.mutate(addr.id)}
                            className="rounded border border-red-200 px-2.5 py-1 text-[11px] text-red-700 hover:bg-red-50"
                          >
                            Remove
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>

              {canUpdate ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Add Address
                  </h3>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Address Type
                    </label>
                    <select
                      value={addressType}
                      onChange={(e) =>
                        setAddressType(
                          e.target.value as 'HOME' | 'OFFICE' | 'OTHER',
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {CUSTOMER_ADDRESS_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <TextInput
                    label="Address Line 1 *"
                    value={addressLine1}
                    onChange={(e) => setAddressLine1(e.target.value)}
                  />
                  <TextInput
                    label="City *"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                  <TextInput
                    label="State"
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                  />
                  <TextInput
                    label="PIN Code"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={isDefaultAddr}
                      onChange={(e) => setIsDefaultAddr(e.target.checked)}
                    />
                    <span>Set as default address</span>
                  </label>
                  <button
                    type="button"
                    disabled={
                      addAddressMutation.isPending ||
                      !addressLine1.trim() ||
                      !city.trim()
                    }
                    onClick={() => addAddressMutation.mutate()}
                    className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                  >
                    Save Address
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'activity' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-[#0f2942]" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      Branch-Aware Activity Timeline
                    </h2>
                  </div>
                  <select
                    value={activityBranchId}
                    onChange={(e) => setActivityBranchId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  >
                    <option value="">All Authorized Branches</option>
                    {(ctx?.authorizedBranches ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                {activityQuery.isLoading ? (
                  <p className="text-xs text-slate-500">Loading timeline...</p>
                ) : (activityQuery.data?.items ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No interactions matching this filter.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(activityQuery.data?.items ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-slate-200 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {item.title}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {new Date(item.occurredAt).toLocaleString()}
                          </span>
                        </div>
                        {item.summary ? (
                          <p className="text-slate-600 mt-1">{item.summary}</p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-slate-500">
                          <span className="font-mono">{item.eventType}</span>
                          {item.branch ? (
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="h-3 w-3" />
                              {item.branch.name} ({item.branch.code})
                            </span>
                          ) : null}
                          {item.actor ? (
                            <span>
                              By {item.actor.firstName} {item.actor.lastName}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {canNotes ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Record Branch Visit / Interaction
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tagged automatically to active branch:{' '}
                    <strong>{ctx?.activeBranchName ?? 'Organization'}</strong>
                  </p>
                  <TextInput
                    label="Interaction Title *"
                    placeholder="e.g. Visited branch for frame adjustment"
                    value={visitTitle}
                    onChange={(e) => setVisitTitle(e.target.value)}
                  />
                  <textarea
                    rows={3}
                    placeholder="Optional details..."
                    value={visitSummary}
                    onChange={(e) => setVisitSummary(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={visitMutation.isPending || !visitTitle.trim()}
                    onClick={() => visitMutation.mutate()}
                    className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                  >
                    Record Interaction
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'notes' ? (
            !customer.canViewNotes ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-600 space-y-2">
                <Lock className="h-6 w-6 text-slate-400 mx-auto" />
                <div className="font-semibold text-slate-800">
                  Restricted Internal Notes
                </div>
                <p>
                  Your current role permissions do not allow viewing or adding
                  internal customer notes (`customers.add_notes`).
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Internal CRM Notes
                  </h2>
                  {customer.notes.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      <MessageSquare className="h-6 w-6 text-slate-300 mx-auto mb-1" />
                      No notes recorded yet.
                    </div>
                  ) : (
                    customer.notes.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-lg border border-slate-200 p-3.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            {n.author
                              ? `${n.author.firstName} ${n.author.lastName}`
                              : 'System'}{' '}
                            {n.branch ? `· ${n.branch.name}` : ''}
                          </span>
                          <span>{new Date(n.createdAt).toLocaleString()}</span>
                        </div>
                        <p className="text-slate-900 whitespace-pre-wrap">
                          {n.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {canNotes ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Add Internal Note
                    </h3>
                    <textarea
                      rows={4}
                      value={noteContent}
                      onChange={(e) => setNoteContent(e.target.value)}
                      placeholder="Write staff-only CRM note..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={noteInternal}
                        onChange={(e) => setNoteInternal(e.target.checked)}
                      />
                      <span>Internal note (staff-only)</span>
                    </label>
                    <button
                      type="button"
                      disabled={noteMutation.isPending || !noteContent.trim()}
                      onClick={() => noteMutation.mutate()}
                      className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                    >
                      Save Note
                    </button>
                  </div>
                ) : null}
              </div>
            )
          ) : null}

          {activeTab === 'tags' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Assigned Customer Tags
                </h2>
                {customer.tags.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No tags assigned to this customer yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {customer.tags.map((t) => (
                      <div
                        key={t.id}
                        className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                      >
                        <Tag className="h-3 w-3 text-[#0f2942]" />
                        <span className="font-medium text-slate-900">
                          {t.name}
                        </span>
                        {canTags ? (
                          <button
                            type="button"
                            onClick={() => removeTagMutation.mutate(t.id)}
                            className="text-slate-400 hover:text-red-600"
                          >
                            ×
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {canTags ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Assign Tag
                  </h3>
                  <select
                    value={selectedTagId}
                    onChange={(e) => {
                      setSelectedTagId(e.target.value);
                      if (e.target.value) setNewTagName('');
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Select existing tag...</option>
                    {(orgTagsQuery.data ?? []).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <TextInput
                    label="Or Create & Assign New Tag"
                    placeholder="e.g. Follow-up required"
                    value={newTagName}
                    onChange={(e) => {
                      setNewTagName(e.target.value);
                      if (e.target.value) setSelectedTagId('');
                    }}
                  />
                  <button
                    type="button"
                    disabled={
                      assignTagMutation.isPending ||
                      (!selectedTagId && !newTagName.trim())
                    }
                    onClick={() => assignTagMutation.mutate()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Assign Tag
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'consents' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#0f2942]" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      Communication Consent Preferences
                    </h2>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-800">
                    Marketing Status:{' '}
                    {customer.consent?.marketingConsentStatus ?? 'NOT_GIVEN'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="font-semibold text-slate-800">
                      Transactional Channels
                    </div>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={smsTrans}
                        disabled={!canConsents}
                        onChange={(e) =>
                          setConsentDraft((d) => ({
                            ...d,
                            smsTransactional: e.target.checked,
                          }))
                        }
                      />
                      <span>SMS transactional</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={emailTrans}
                        disabled={!canConsents}
                        onChange={(e) =>
                          setConsentDraft((d) => ({
                            ...d,
                            emailTransactional: e.target.checked,
                          }))
                        }
                      />
                      <span>Email transactional</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={waTrans}
                        disabled={!canConsents}
                        onChange={(e) =>
                          setConsentDraft((d) => ({
                            ...d,
                            whatsappTransactional: e.target.checked,
                          }))
                        }
                      />
                      <span>WhatsApp transactional</span>
                    </label>
                  </div>

                  <div className="rounded-lg border border-slate-200 p-4 space-y-2">
                    <div className="font-semibold text-slate-800">
                      Promotional Marketing Channels
                    </div>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={smsMkt}
                        disabled={!canConsents}
                        onChange={(e) =>
                          setConsentDraft((d) => ({
                            ...d,
                            smsMarketing: e.target.checked,
                          }))
                        }
                      />
                      <span>SMS marketing</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={emailMkt}
                        disabled={!canConsents}
                        onChange={(e) =>
                          setConsentDraft((d) => ({
                            ...d,
                            emailMarketing: e.target.checked,
                          }))
                        }
                      />
                      <span>Email marketing</span>
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={waMkt}
                        disabled={!canConsents}
                        onChange={(e) =>
                          setConsentDraft((d) => ({
                            ...d,
                            whatsappMarketing: e.target.checked,
                          }))
                        }
                      />
                      <span>WhatsApp marketing</span>
                    </label>
                  </div>
                </div>

                {canConsents ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <TextInput
                      label="Consent Source"
                      value={consentSource}
                      onChange={(e) =>
                        setConsentDraft((d) => ({
                          ...d,
                          consentSource: e.target.value,
                        }))
                      }
                    />
                    <TextInput
                      label="Change Reason"
                      placeholder="e.g. Customer requested WhatsApp opt-out"
                      value={consentReason}
                      onChange={(e) => setConsentReason(e.target.value)}
                    />
                    <button
                      type="button"
                      disabled={consentMutation.isPending}
                      onClick={() => consentMutation.mutate()}
                      className="rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
                    >
                      Save Consent Preferences
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
                <h3 className="text-sm font-semibold text-slate-900">
                  Consent Audit History
                </h3>
                {customer.consentHistory.length === 0 ? (
                  <p className="text-slate-500">
                    No consent changes recorded since registration.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {customer.consentHistory.map((h) => (
                      <div
                        key={h.id}
                        className="rounded border border-slate-200 p-2.5 space-y-1"
                      >
                        <div className="font-medium text-slate-800">
                          {String(
                            (h.newState as { marketingConsentStatus?: string })
                              .marketingConsentStatus ?? 'UPDATED',
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {new Date(h.changedAt).toLocaleString()} ·{' '}
                          {h.consentSource || 'STAFF_UPDATE'}
                        </div>
                        {h.reason ? (
                          <div className="text-[11px] text-slate-600">
                            {h.reason}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {activeTab === 'related' ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Linked Business & Clinical Records
              </h2>
              <p className="text-slate-600">{customer.relatedRecords.note}</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="rounded-lg border border-dashed border-slate-300 p-4">
                  <div className="font-semibold text-slate-800">
                    Clinic & Prescriptions
                  </div>
                  <p className="text-slate-500 mt-1">
                    Clinic module pending — clinical patient identities and
                    prescriptions remain logically separated from CRM.
                  </p>
                </div>
                <div className="rounded-lg border border-dashed border-slate-300 p-4">
                  <div className="font-semibold text-slate-800">
                    Sales & Billing
                  </div>
                  <p className="text-slate-500 mt-1">
                    Sales & POS module pending — branch invoices and payments
                    will link here once implemented.
                  </p>
                </div>
                <div className="rounded-lg border border-dashed border-slate-300 p-4">
                  <div className="font-semibold text-slate-800">
                    Orders & Lab Tracking
                  </div>
                  <p className="text-slate-500 mt-1">
                    Orders module pending — spectacle/lab orders and delivery
                    records will link here once implemented.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </WorkspaceShell>
  );
}

export default function CustomerDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
          Loading customer profile...
        </div>
      }
    >
      <CustomerDetailContent />
    </Suspense>
  );
}
