'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface FamilyResponse {
  familyLinks: Array<{
    id: string;
    relationshipType: string;
    isAuthorizedRepresentative: boolean;
    member: { id: string; displayName: string; customerNumber: string };
  }>;
  authorizedDependents: Array<{
    id: string;
    patientId: string;
    patientNumber: string;
    patientName: string;
    relationship: string;
    isAuthorizedRepresentative: boolean;
  }>;
}

export default function PortalFamilyPage() {
  const [data, setData] = useState<FamilyResponse | null>(null);
  const [memberName, setMemberName] = useState('');
  const [relationshipType, setRelationshipType] = useState('SPOUSE');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<FamilyResponse>('/portal/family')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load family');
      });
    return () => {
      active = false;
    };
  }, []);

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await portalApiRequest('/portal/family/requests', {
        method: 'POST',
        body: { memberName, relationshipType, phone: phone || undefined },
      });
      setMemberName('');
      setPhone('');
      setMessage('Family link request submitted to your optical shop.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    }
  }

  return (
    <PortalShell
      title="Family & Dependents"
      subtitle="Linked family members and explicitly authorized clinical dependents"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {message ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      ) : null}

      <div className="space-y-6">
        <form
          onSubmit={submitRequest}
          className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Family Member Name"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={relationshipType}
            onChange={(e) => setRelationshipType(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="SPOUSE">SPOUSE</option>
            <option value="CHILD">CHILD</option>
            <option value="PARENT">PARENT</option>
            <option value="OTHER">OTHER</option>
          </select>
          <input
            placeholder="Phone (optional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Request Family Link
          </button>
        </form>

        {!data ? (
          <div className="text-sm text-slate-500">Loading family records...</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Linked Family Members
              </h2>
              <div className="space-y-2 text-xs">
                {data.familyLinks.length === 0 ? (
                  <div className="text-slate-500">No family links yet.</div>
                ) : (
                  data.familyLinks.map((f) => (
                    <div
                      key={f.id}
                      className="flex justify-between rounded border border-slate-100 p-2.5"
                    >
                      <span>
                        <strong>{f.member.displayName}</strong> (
                        {f.relationshipType})
                      </span>
                      <span className="text-slate-500">
                        {f.member.customerNumber}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Authorized Clinical Dependents
              </h2>
              <div className="space-y-2 text-xs">
                {data.authorizedDependents.length === 0 ? (
                  <div className="text-slate-500">
                    No authorized dependent clinical records.
                  </div>
                ) : (
                  data.authorizedDependents.map((d) => (
                    <div
                      key={d.id}
                      className="flex justify-between rounded border border-slate-100 p-2.5"
                    >
                      <span>
                        <strong>{d.patientName}</strong> ({d.relationship})
                      </span>
                      <span className="text-emerald-700">
                        {d.isAuthorizedRepresentative ? 'Authorized' : 'Limited'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}
