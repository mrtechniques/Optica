'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Factory, Tags } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function BrandsManufacturersPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [mfgCode, setMfgCode] = useState('');
  const [mfgName, setMfgName] = useState('');
  const [mfgCountry, setMfgCountry] = useState('');
  const [mfgBusy, setMfgBusy] = useState(false);

  const [brandCode, setBrandCode] = useState('');
  const [brandName, setBrandName] = useState('');
  const [brandMfgId, setBrandMfgId] = useState('');
  const [brandBusy, setBrandBusy] = useState(false);

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: brands } = useQuery({
    queryKey: ['catalog', 'brands'],
    queryFn: () => catalogApi.listBrands(),
  });
  const { data: manufacturers } = useQuery({
    queryKey: ['catalog', 'manufacturers'],
    queryFn: () => catalogApi.listManufacturers(),
  });

  const canManage =
    context?.isOwner ||
    (context?.permissions ?? []).includes('products.manage_brands');

  async function handleCreateMfg(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setMfgBusy(true);
    try {
      await catalogApi.createManufacturer({
        code: mfgCode.trim(),
        name: mfgName.trim(),
        countryOfOrigin: mfgCountry.trim() || undefined,
      });
      setMfgCode('');
      setMfgName('');
      setMfgCountry('');
      setSuccess('Manufacturer created.');
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'manufacturers'],
      });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to create manufacturer',
      );
    } finally {
      setMfgBusy(false);
    }
  }

  async function handleCreateBrand(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBrandBusy(true);
    try {
      await catalogApi.createBrand({
        code: brandCode.trim(),
        name: brandName.trim(),
        manufacturerId: brandMfgId || undefined,
      });
      setBrandCode('');
      setBrandName('');
      setBrandMfgId('');
      setSuccess('Brand created.');
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'brands'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to create brand',
      );
    } finally {
      setBrandBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Brands & Manufacturers"
      subtitle="Maintain optical eyewear houses, lens manufacturers, and brand master records."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products', href: '/organization/products' },
        { label: 'Brands & Manufacturers' },
      ]}
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Tags className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Brands ({brands?.length ?? 0})
            </h2>
          </div>
          {canManage ? (
            <form
              onSubmit={handleCreateBrand}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3"
            >
              <TextInput
                label="Code *"
                value={brandCode}
                onChange={(e) => setBrandCode(e.target.value)}
                placeholder="RAYBAN"
                required
              />
              <TextInput
                label="Brand Name *"
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="Ray-Ban"
                required
              />
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Manufacturer
                </label>
                <select
                  value={brandMfgId}
                  onChange={(e) => setBrandMfgId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {(manufacturers ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={brandBusy}
                  className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {brandBusy ? 'Saving...' : 'Add Brand'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="divide-y divide-slate-100">
            {(brands ?? []).map((b) => (
              <div key={b.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium text-slate-900">{b.name}</span>
                  <span className="ml-2 font-mono text-xs text-slate-500">
                    {b.code}
                  </span>
                  {b.manufacturer ? (
                    <div className="text-xs text-slate-500">
                      Manufacturer: {b.manufacturer.name}
                    </div>
                  ) : null}
                </div>
                <span className="text-xs text-slate-500">
                  {b._count?.products ?? 0} products
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Factory className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Manufacturers ({manufacturers?.length ?? 0})
            </h2>
          </div>
          {canManage ? (
            <form
              onSubmit={handleCreateMfg}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3"
            >
              <TextInput
                label="Code *"
                value={mfgCode}
                onChange={(e) => setMfgCode(e.target.value)}
                placeholder="ESSILOR"
                required
              />
              <TextInput
                label="Name *"
                value={mfgName}
                onChange={(e) => setMfgName(e.target.value)}
                placeholder="EssilorLuxottica"
                required
              />
              <TextInput
                label="Country"
                value={mfgCountry}
                onChange={(e) => setMfgCountry(e.target.value)}
                placeholder="France"
              />
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={mfgBusy}
                  className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {mfgBusy ? 'Saving...' : 'Add Manufacturer'}
                </button>
              </div>
            </form>
          ) : null}

          <div className="divide-y divide-slate-100">
            {(manufacturers ?? []).map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium text-slate-900">{m.name}</span>
                  <span className="ml-2 font-mono text-xs text-slate-500">
                    {m.code}
                  </span>
                  {m.countryOfOrigin ? (
                    <div className="text-xs text-slate-500">
                      Origin: {m.countryOfOrigin}
                    </div>
                  ) : null}
                </div>
                <span className="text-xs text-slate-500">
                  {m._count?.brands ?? 0} brands
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
