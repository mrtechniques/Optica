'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';
import { customersApi } from '@/lib/customers-api';

export default function NewPatientPage() {
  const router = useRouter();
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [primaryContact, setPrimaryContact] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: customerMatches } = useQuery({
    queryKey: ['clinic', 'customer-lookup', customerSearch],
    queryFn: () =>
      customersApi.listCustomers({ search: customerSearch, limit: 8 }),
    enabled: customerSearch.trim().length >= 2,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      clinicApi.createPatient({
        customerId: customerId || null,
        firstName,
        lastName: lastName || null,
        dateOfBirth: dateOfBirth || null,
        primaryContact: primaryContact || null,
      }),
    onSuccess: (patient) => {
      router.push(`/organization/clinic/patients/${patient.id}`);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to register patient',
      );
    },
  });

  return (
    <WorkspaceShell
      title="Register Patient"
      subtitle="Create an independent clinical patient identity, optionally linked to an existing CRM customer."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Patients', href: '/organization/clinic/patients' },
        { label: 'New' },
      ]}
    >
      <div className="max-w-2xl space-y-5">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Link Existing CRM Customer (Optional)
            </label>
            <input
              type="text"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search customer name or phone..."
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            {customerMatches?.items && customerMatches.items.length > 0 && (
              <div className="mt-1 rounded border border-slate-200 divide-y divide-slate-100">
                {customerMatches.items.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCustomerId(c.id);
                      setFirstName(c.firstName);
                      setLastName(c.lastName ?? '');
                      setPrimaryContact(c.primaryPhone ?? '');
                      setCustomerSearch(
                        `${c.displayName} (${c.customerNumber})`,
                      );
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                  >
                    {c.displayName} ({c.customerNumber})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                First Name *
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Last Name
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Primary Contact
              </label>
              <input
                type="text"
                value={primaryContact}
                onChange={(e) => setPrimaryContact(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!firstName.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Register Patient
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
