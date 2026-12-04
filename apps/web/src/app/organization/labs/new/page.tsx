'use client';

import { useMutation } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

export default function NewLaboratoryPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [turnaround, setTurnaround] = useState('5');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      spectacleOrdersApi.createLaboratory({
        name,
        city: city || null,
        phone: phone || null,
        standardTurnaroundDays: Number(turnaround || 5),
      }),
    onSuccess: (lab) => {
      router.push(`/organization/labs/${lab.id}`);
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to register laboratory',
      ),
  });

  return (
    <WorkspaceShell
      title="Register Optical Laboratory"
      subtitle="Add an outsourced laboratory partner for lens fabrication and coatings."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Laboratories', href: '/organization/labs' },
        { label: 'New' },
      ]}
    >
      <div className="max-w-xl space-y-4">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Laboratory Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Essilor Rx Lab"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                City
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Standard Turnaround (Days)
            </label>
            <input
              type="number"
              min={1}
              max={60}
              value={turnaround}
              onChange={(e) => setTurnaround(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={!name.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Register Laboratory
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
