'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface ProfileData {
  customerNumber: string;
  firstName: string;
  lastName: string | null;
  primaryPhone: string | null;
  email: string | null;
  addresses: Array<{
    addressLine1: string;
    city: string | null;
    state: string | null;
    postalCode: string | null;
  }>;
}

export default function PortalProfilePage() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [meta, setMeta] = useState<{
    customerNumber: string;
    email: string | null;
    primaryPhone: string | null;
  } | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<ProfileData>('/portal/profile')
      .then((res) => {
        if (!active) return;
        setFirstName(res.firstName);
        setLastName(res.lastName ?? '');
        setAddressLine1(res.addresses[0]?.addressLine1 ?? '');
        setCity(res.addresses[0]?.city ?? '');
        setStateName(res.addresses[0]?.state ?? '');
        setPostalCode(res.addresses[0]?.postalCode ?? '');
        setMeta({
          customerNumber: res.customerNumber,
          email: res.email,
          primaryPhone: res.primaryPhone,
        });
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load profile');
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    setError(null);
    try {
      await portalApiRequest('/portal/profile', {
        method: 'PATCH',
        body: {
          firstName,
          lastName,
          addressLine1,
          city,
          state: stateName,
          postalCode,
        },
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    }
  }

  return (
    <PortalShell
      title="My Profile"
      subtitle="Manage your permitted contact details and address"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Profile updated successfully.
        </div>
      ) : null}

      {meta ? (
        <form
          onSubmit={handleSave}
          className="grid max-w-2xl gap-4 rounded-lg border border-slate-200 bg-white p-6 sm:grid-cols-2"
        >
          <div className="text-xs text-slate-500 sm:col-span-2">
            Customer #: <strong>{meta.customerNumber}</strong> · Verified Email:{' '}
            <strong>{meta.email ?? 'N/A'}</strong> · Phone:{' '}
            <strong>{meta.primaryPhone ?? 'N/A'}</strong>
          </div>
          <input
            required
            placeholder="First Name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Last Name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Address Line 1"
            value={addressLine1}
            onChange={(e) => setAddressLine1(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
          />
          <input
            placeholder="City"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="State"
            value={stateName}
            onChange={(e) => setStateName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="PIN Code"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white sm:col-span-2"
          >
            Save Profile
          </button>
        </form>
      ) : (
        <div className="text-sm text-slate-500">Loading profile...</div>
      )}
    </PortalShell>
  );
}
