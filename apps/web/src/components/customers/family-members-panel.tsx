'use client';

import {
  CUSTOMER_GENDERS,
  CUSTOMER_RELATIONSHIP_LABELS,
  CUSTOMER_RELATIONSHIP_TYPES,
} from '@optica/validators';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Crown,
  Link2,
  Search,
  Unlink,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import {
  customersApi,
  type CustomerDetailResponse,
} from '@/lib/customers-api';

interface FamilyMembersPanelProps {
  customer: CustomerDetailResponse;
  canUpdate: boolean;
  canCreate: boolean;
  onSuccess: (message: string) => Promise<void>;
  onError: (err: unknown, fallback: string) => void;
}

export function FamilyMembersPanel({
  customer,
  canUpdate,
  canCreate,
  onSuccess,
  onError,
}: FamilyMembersPanelProps) {
  // Link existing customer state
  const [searchQ, setSearchQ] = useState('');
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [linkRelType, setLinkRelType] =
    useState<(typeof CUSTOMER_RELATIONSHIP_TYPES)[number]>('SON');
  const [linkDesc, setLinkDesc] = useState('');
  const [linkPrimaryContact, setLinkPrimaryContact] = useState(false);
  const [linkAuthorizedRep, setLinkAuthorizedRep] = useState(false);
  const [linkAsDependent, setLinkAsDependent] = useState(false);

  // Register new family member state
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState(customer.lastName ?? '');
  const [newDob, setNewDob] = useState('');
  const [newGender, setNewGender] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCareOf, setNewCareOf] = useState(customer.displayName);
  const [newRelType, setNewRelType] =
    useState<(typeof CUSTOMER_RELATIONSHIP_TYPES)[number]>('SON');
  const [newDesc, setNewDesc] = useState('');
  const [newAsDependent, setNewAsDependent] = useState(true);
  const [newPrimaryContact, setNewPrimaryContact] = useState(false);
  const [newAuthorizedRep, setNewAuthorizedRep] = useState(false);

  // Change primary account holder state
  const [holderSearchQ, setHolderSearchQ] = useState('');
  const [selectedHolderId, setSelectedHolderId] = useState('');

  const candidateSearchQuery = useQuery({
    queryKey: ['family-candidate-search', searchQ],
    queryFn: () =>
      customersApi.listCustomers({
        q: searchQ.trim(),
        status: 'ACTIVE',
        limit: 8,
      }),
    enabled: searchQ.trim().length >= 2,
  });

  const holderSearchQuery = useQuery({
    queryKey: ['primary-holder-search', holderSearchQ],
    queryFn: () =>
      customersApi.listCustomers({
        q: holderSearchQ.trim(),
        status: 'ACTIVE',
        limit: 8,
      }),
    enabled: holderSearchQ.trim().length >= 2,
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      customersApi.linkFamilyMember(customer.id, {
        relatedCustomerId: selectedExistingId,
        relationshipType: linkRelType,
        relationshipDescription:
          linkRelType === 'OTHER' ? linkDesc.trim() : linkDesc.trim() || undefined,
        isPrimaryContact: linkPrimaryContact,
        isAuthorizedRepresentative: linkAuthorizedRep,
        linkAsPrimaryAccountDependent: linkAsDependent,
      }),
    onSuccess: () => {
      setSelectedExistingId('');
      setSearchQ('');
      setLinkDesc('');
      return onSuccess('Linked existing customer into family relationships.');
    },
    onError: (e) => onError(e, 'Failed to link existing family member.'),
  });

  const registerMutation = useMutation({
    mutationFn: () =>
      customersApi.registerFamilyMember(customer.id, {
        firstName: newFirstName.trim(),
        lastName: newLastName.trim() || undefined,
        dateOfBirth: newDob || undefined,
        gender: newGender || undefined,
        primaryPhone: newPhone.trim() || undefined,
        careOfName: newCareOf.trim() || undefined,
        category: 'FAMILY',
        relationshipType: newRelType,
        relationshipDescription:
          newRelType === 'OTHER' ? newDesc.trim() : newDesc.trim() || undefined,
        setAsPrimaryAccountDependent: newAsDependent,
        isPrimaryContact: newPrimaryContact,
        isAuthorizedRepresentative: newAuthorizedRep,
        confirmDuplicate: true,
      }),
    onSuccess: (res) => {
      setNewFirstName('');
      setNewDob('');
      setNewPhone('');
      setNewDesc('');
      return onSuccess(
        `Registered family member ${res.member.displayName} (${res.member.customerNumber}).`,
      );
    },
    onError: (e) => onError(e, 'Failed to register new family member.'),
  });

  const updateHolderMutation = useMutation({
    mutationFn: (nextHolderId: string | null) =>
      customersApi.updatePrimaryAccountHolder(customer.id, {
        primaryAccountHolderId: nextHolderId,
        reason: nextHolderId
          ? 'Assigned primary account holder'
          : 'Promoted to independent account holder',
      }),
    onSuccess: () => {
      setSelectedHolderId('');
      setHolderSearchQ('');
      return onSuccess('Updated primary account holder status.');
    },
    onError: (e) => {
      onError(
        e instanceof ApiClientError ? e : null,
        'Unable to update primary account holder.',
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: (relationshipId: string) =>
      customersApi.removeFamilyRelationship(customer.id, relationshipId),
    onSuccess: () =>
      onSuccess(
        'Family relationship removed. Both customer profiles remain preserved.',
      ),
    onError: (e) => onError(e, 'Failed to remove family relationship.'),
  });

  const accountRoleLabel =
    customer.accountRole === 'PRIMARY_ACCOUNT_HOLDER'
      ? 'Primary Account Holder'
      : customer.accountRole === 'FAMILY_MEMBER'
        ? 'Linked Family Member'
        : 'Independent Customer';

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-[#0f2942]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Account Ownership & C/O Hierarchy
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Family links stay separate from clinical identity and private
              permissions. C/O names do not grant automatic guardianship.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-800">
            {accountRoleLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg border border-slate-200 p-4 space-y-2">
            <div className="text-slate-500 font-medium">C/O Name</div>
            <div className="font-semibold text-slate-900">
              {customer.careOfName || 'None specified'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-4 space-y-2">
            <div className="text-slate-500 font-medium">
              Primary Account Holder
            </div>
            {customer.primaryAccountHolder ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link
                    href={`/organization/customers/${customer.primaryAccountHolder.id}`}
                    className="font-semibold text-[#0f2942] hover:underline"
                  >
                    {customer.primaryAccountHolder.displayName} (
                    {customer.primaryAccountHolder.customerNumber})
                  </Link>
                </div>
                {canUpdate ? (
                  <button
                    type="button"
                    disabled={updateHolderMutation.isPending}
                    onClick={() => updateHolderMutation.mutate(null)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Make Independent Holder
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="font-semibold text-slate-900">
                Self (Independent / Primary Account)
              </div>
            )}
          </div>
        </div>

        {canUpdate && customer.status !== 'MERGED' ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3 text-xs">
            <div className="font-semibold text-slate-800">
              Change Primary Account Holder
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label className="block text-[11px] text-slate-600">
                  Search Customer to Set as Primary Holder
                </label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={holderSearchQ}
                    onChange={(e) => setHolderSearchQ(e.target.value)}
                    placeholder="Type name, phone, or CUS-..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
              </div>
              <select
                value={selectedHolderId}
                onChange={(e) => setSelectedHolderId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">Select target primary holder...</option>
                {(holderSearchQuery.data?.items ?? [])
                  .filter((c) => c.id !== customer.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.displayName} ({c.customerNumber})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!selectedHolderId || updateHolderMutation.isPending}
                onClick={() => updateHolderMutation.mutate(selectedHolderId)}
                className="rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
              >
                Assign Primary Holder
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#0f2942]" />
          <h2 className="text-sm font-semibold text-slate-900">
            Linked Family Members & Relationships ({customer.familyMembers.length})
          </h2>
        </div>

        {customer.familyMembers.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No family relationships linked yet. Add an existing customer or
            register a new family member below.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {customer.familyMembers.map((rel) => (
              <div
                key={rel.relationshipId}
                className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/organization/customers/${rel.member.id}`}
                      className="font-semibold text-[#0f2942] hover:underline"
                    >
                      {rel.member.displayName}
                    </Link>
                    <span className="font-mono text-slate-500">
                      ({rel.member.customerNumber})
                    </span>
                    <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-800">
                      {rel.displayRelationship}
                    </span>
                    {rel.isPrimaryContact ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                        Primary Contact
                      </span>
                    ) : null}
                    {rel.isAuthorizedRepresentative ? (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                        Authorized Representative
                      </span>
                    ) : null}
                  </div>
                  <div className="text-slate-600">
                    Phone: {rel.member.primaryPhone || '—'} · C/O:{' '}
                    {rel.member.careOfName || '—'} · Status: {rel.member.status}
                    {rel.relationshipDescription
                      ? ` · Note: ${rel.relationshipDescription}`
                      : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/organization/customers/${rel.member.id}`}
                    className="rounded border border-slate-300 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Open Profile
                  </Link>
                  {canUpdate ? (
                    <button
                      type="button"
                      disabled={removeMutation.isPending}
                      onClick={() => removeMutation.mutate(rel.relationshipId)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1.5 text-[11px] text-red-700 hover:bg-red-50"
                    >
                      <Unlink className="h-3 w-3" />
                      Remove Link
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {customer.status !== 'MERGED' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {canUpdate ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#0f2942]" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Link Existing Customer as Family Member
                </h3>
              </div>
              <TextInput
                label="Search Existing Customers (Min 2 chars)"
                placeholder="Search by name, phone, or CUS-..."
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
              />
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select Customer *
                </label>
                <select
                  value={selectedExistingId}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Choose from matching customers...</option>
                  {(candidateSearchQuery.data?.items ?? [])
                    .filter((c) => c.id !== customer.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.displayName} ({c.customerNumber})
                        {c.primaryPhone ? ` · ${c.primaryPhone}` : ''}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Relationship Type *
                </label>
                <select
                  value={linkRelType}
                  onChange={(e) =>
                    setLinkRelType(
                      e.target
                        .value as (typeof CUSTOMER_RELATIONSHIP_TYPES)[number],
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {CUSTOMER_RELATIONSHIP_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {CUSTOMER_RELATIONSHIP_LABELS[rt]}
                    </option>
                  ))}
                </select>
              </div>
              <TextInput
                label={
                  linkRelType === 'OTHER'
                    ? 'Relationship Description *'
                    : 'Description (Optional)'
                }
                placeholder="e.g. Cousin, Uncle, Authorized family buyer"
                value={linkDesc}
                onChange={(e) => setLinkDesc(e.target.value)}
              />
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={linkAsDependent}
                  onChange={(e) => setLinkAsDependent(e.target.checked)}
                />
                <span>Make this customer their Primary Account Holder</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={linkPrimaryContact}
                  onChange={(e) => setLinkPrimaryContact(e.target.checked)}
                />
                <span>Mark as Primary Family Contact</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={linkAuthorizedRep}
                  onChange={(e) => setLinkAuthorizedRep(e.target.checked)}
                />
                <span>Authorized Representative (explicit consent)</span>
              </label>
              <button
                type="button"
                disabled={
                  linkMutation.isPending ||
                  !selectedExistingId ||
                  (linkRelType === 'OTHER' && !linkDesc.trim())
                }
                onClick={() => linkMutation.mutate()}
                className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
              >
                {linkMutation.isPending ? 'Linking...' : 'Link Existing Customer'}
              </button>
            </div>
          ) : null}

          {canCreate ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#0f2942]" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Register New Family Member Profile
                </h3>
              </div>
              <p className="text-[11px] text-slate-500">
                Creates an independent customer profile with its own unique
                customer number (`CUS-...`) for future prescriptions and visits.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextInput
                  label="First Name *"
                  placeholder="e.g. Ahmed"
                  value={newFirstName}
                  onChange={(e) => setNewFirstName(e.target.value)}
                />
                <TextInput
                  label="Last Name"
                  value={newLastName}
                  onChange={(e) => setNewLastName(e.target.value)}
                />
                <TextInput
                  label="Date of Birth"
                  type="date"
                  value={newDob}
                  onChange={(e) => setNewDob(e.target.value)}
                />
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Gender
                  </label>
                  <select
                    value={newGender}
                    onChange={(e) => setNewGender(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="">Not specified</option>
                    {CUSTOMER_GENDERS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <TextInput
                  label="Phone (Optional)"
                  placeholder="Optional own or shared phone"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                />
                <TextInput
                  label="C/O Name"
                  value={newCareOf}
                  onChange={(e) => setNewCareOf(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Relationship to {customer.firstName} *
                </label>
                <select
                  value={newRelType}
                  onChange={(e) =>
                    setNewRelType(
                      e.target
                        .value as (typeof CUSTOMER_RELATIONSHIP_TYPES)[number],
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  {CUSTOMER_RELATIONSHIP_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {CUSTOMER_RELATIONSHIP_LABELS[rt]}
                    </option>
                  ))}
                </select>
              </div>
              {newRelType === 'OTHER' ? (
                <TextInput
                  label="Relationship Description *"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              ) : null}
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newAsDependent}
                  onChange={(e) => setNewAsDependent(e.target.checked)}
                />
                <span>Link under Primary Account Holder</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newPrimaryContact}
                  onChange={(e) => setNewPrimaryContact(e.target.checked)}
                />
                <span>Mark as Primary Contact</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={newAuthorizedRep}
                  onChange={(e) => setNewAuthorizedRep(e.target.checked)}
                />
                <span>Authorized Representative</span>
              </label>
              <button
                type="button"
                disabled={
                  registerMutation.isPending ||
                  !newFirstName.trim() ||
                  (newRelType === 'OTHER' && !newDesc.trim())
                }
                onClick={() => registerMutation.mutate()}
                className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
              >
                {registerMutation.isPending
                  ? 'Registering...'
                  : 'Register & Link Family Member'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
