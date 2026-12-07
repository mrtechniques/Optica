'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface OrgListItem {
  id: string;
  name: string;
  legalName: string;
  slug: string;
  gstin: string | null;
  status: string;
  suspendedReason: string | null;
  createdAt: string;
  counts: {
    branches: number;
    users: number;
    invoices: number;
    patients: number;
  };
}

export default function PlatformOrganizationsPage() {
  const [items, setItems] = useState<OrgListItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showProvision, setShowProvision] = useState(false);

  const [name, setName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [gstin, setGstin] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOrgs = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter) params.set('status', statusFilter);
    const res = await platformApiRequest<{ items: OrgListItem[] }>(
      `/platform/organizations?${params.toString()}`,
    );
    return res.items;
  }, [search, statusFilter]);

  useEffect(() => {
    let active = true;
    loadOrgs()
      .then((rows) => {
        if (!active) return;
        setItems(rows);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load organizations');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadOrgs]);

  async function handleProvision(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await platformApiRequest('/platform/organizations', {
        method: 'POST',
        body: {
          name,
          legalName,
          ownerEmail,
          ownerFullName,
          ownerPassword,
          gstin: gstin || undefined,
        },
      });
      setShowProvision(false);
      setName('');
      setLegalName('');
      setOwnerEmail('');
      setOwnerFullName('');
      setOwnerPassword('');
      setGstin('');
      await loadOrgs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provisioning failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PlatformShell
      title="Tenant Organizations"
      subtitle="Search, inspect, provision, suspend, or reactivate tenant businesses"
      actions={
        <button
          type="button"
          onClick={() => setShowProvision((prev) => !prev)}
          className="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
        >
          {showProvision ? 'Close Provision Form' : '+ Provision Organization'}
        </button>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {showProvision ? (
          <form
            onSubmit={handleProvision}
            className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2"
          >
            <input
              required
              placeholder="Trade Name (e.g. VisionCare Optical)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Legal Name (e.g. VisionCare Pvt Ltd)"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Owner Email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Owner Full Name"
              value={ownerFullName}
              onChange={(e) => setOwnerFullName(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="password"
              minLength={8}
              placeholder="Initial Owner Password (min 8 chars)"
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="GSTIN (optional)"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                {submitting ? 'Provisioning...' : 'Create Tenant Organization'}
              </button>
            </div>
          </form>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, legal name, slug, GSTIN..."
            className="w-72 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="TRIAL">TRIAL</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Organization</th>
                <th className="px-4 py-3">GSTIN</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Branches / Staff</th>
                <th className="px-4 py-3">Invoices / Patients</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Loading organizations...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No organizations match your filter.
                  </td>
                </tr>
              ) : (
                items.map((org) => (
                  <tr key={org.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{org.name}</div>
                      <div className="text-xs text-slate-500">{org.legalName}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {org.gstin ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          org.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {org.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {org.counts.branches} branches · {org.counts.users} users
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {org.counts.invoices} invoices · {org.counts.patients} patients
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Link
                          href={`/platform/organizations/${org.id}`}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Inspect
                        </Link>
                        <Link
                          href={`/platform/organizations/${org.id}/modules`}
                          className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                        >
                          Modules
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </PlatformShell>
  );
}
