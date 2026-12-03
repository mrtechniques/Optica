'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi, inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

interface TransferLineDraft {
  variantId: string;
  requestedQuantity: string;
  notes: string;
}

export default function NewStockTransferPage() {
  const router = useRouter();
  const [sourceBranchId, setSourceBranchId] = useState('');
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<TransferLineDraft[]>([
    { variantId: '', requestedQuantity: '1', notes: '' },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data: products } = useQuery({
    queryKey: ['catalog', 'products-for-transfer'],
    queryFn: () => catalogApi.listProducts({ limit: 100 }),
  });

  const activeSource = sourceBranchId || context?.activeBranchId || '';
  const activeBranches = (orgBranches?.branches ?? []).filter((b) => b.isActive);

  const variantOptions = (products?.items ?? []).flatMap((p) =>
    p.variants.map((v) => ({
      id: v.id,
      label: `${p.name} — ${v.variantName} (${v.sku})`,
    })),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await inventoryApi.createTransfer({
        sourceBranchId: activeSource || undefined,
        destinationBranchId,
        notes: notes.trim() || undefined,
        items: lines.map((l) => ({
          variantId: l.variantId,
          requestedQuantity: l.requestedQuantity.trim(),
          notes: l.notes.trim() || undefined,
        })),
      });
      router.push(`/organization/inventory/transfers/${created.id}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to create stock transfer',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="New Branch Stock Transfer"
      subtitle="Create a draft transfer requisition from a source branch to an active destination branch."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Transfers', href: '/organization/inventory/transfers' },
        { label: 'New Transfer' },
      ]}
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        {error ? <FormAlert variant="error" message={error} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Source Branch *
            </label>
            <select
              value={activeSource}
              onChange={(e) => setSourceBranchId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select source branch</option>
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Destination Branch *
            </label>
            <select
              value={destinationBranchId}
              onChange={(e) => setDestinationBranchId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select destination branch</option>
              {activeBranches
                .filter((b) => b.id !== activeSource)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
            </select>
          </div>
        </div>

        <TextInput
          label="Transfer Notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Weekly branch replenishment"
        />

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Transfer Line Items
            </h2>
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  { variantId: '', requestedQuantity: '1', notes: '' },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Line
            </button>
          </div>

          <div className="space-y-3">
            {lines.map((line, index) => (
              <div
                key={index}
                className="grid items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6"
              >
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    SKU Variant *
                  </label>
                  <select
                    value={line.variantId}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((row, idx) =>
                          idx === index
                            ? { ...row, variantId: e.target.value }
                            : row,
                        ),
                      )
                    }
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Select SKU</option>
                    {variantOptions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <TextInput
                  label="Requested Qty *"
                  value={line.requestedQuantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((row, idx) =>
                        idx === index
                          ? { ...row, requestedQuantity: e.target.value }
                          : row,
                      ),
                    )
                  }
                  required
                />

                <TextInput
                  label="Line Notes"
                  value={line.notes}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((row, idx) =>
                        idx === index ? { ...row, notes: e.target.value } : row,
                      ),
                    )
                  }
                />

                <div className="flex justify-end">
                  {lines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) =>
                          prev.filter((_, idx) => idx !== index),
                        )
                      }
                      className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <Link
            href="/organization/inventory/transfers"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {busy ? 'Creating...' : 'Create Draft Transfer'}
          </button>
        </div>
      </form>
    </WorkspaceShell>
  );
}
