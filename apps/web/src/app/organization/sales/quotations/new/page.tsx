'use client';

import { useMutation } from '@tanstack/react-query';
import { Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { PosBarcodeLookupItem, salesApi } from '@/lib/sales-api';

interface QuoteLine {
  productId: string;
  variantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: number;
}

export default function NewQuotationPage() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<PosBarcodeLookupItem[]>([]);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [validUntil, setValidUntil] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    try {
      const res = await salesApi.lookupPosBarcode(searchQuery.trim());
      setResults(res.items);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Product search failed');
    }
  };

  const createMutation = useMutation({
    mutationFn: () =>
      salesApi.createQuotation({
        validUntil: validUntil || null,
        notes: notes || null,
        items: lines.map((l) => ({
          productId: l.productId,
          variantId: l.variantId,
          quantity: l.quantity,
        })),
      }),
    onSuccess: (created) => {
      router.push(`/organization/sales/quotations/${created.id}`);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to create quotation',
      );
    },
  });

  return (
    <WorkspaceShell
      title="New Quotation"
      subtitle="Build a price estimate for optical frames, lenses, or accessories."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Quotations', href: '/organization/sales/quotations' },
        { label: 'New' },
      ]}
    >
      <div className="space-y-6 max-w-4xl">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search product by name, SKU, or barcode..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
            >
              <Search className="h-4 w-4" />
              Find
            </button>
          </form>

          {results.length > 0 && (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {results.map((item) => (
                <div
                  key={item.variantId}
                  className="flex items-center justify-between p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{item.productName}</p>
                    <p className="text-xs text-slate-500">
                      {item.variantName} • ₹{Number(item.sellingPrice).toFixed(2)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLines((prev) => [
                        ...prev,
                        {
                          productId: item.productId,
                          variantId: item.variantId,
                          productName: `${item.productName} (${item.variantName})`,
                          sku: item.sku,
                          quantity: 1,
                          unitPrice: Number(item.sellingPrice || 0),
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Quotation Items ({lines.length})
          </h2>
          {lines.map((line, idx) => (
            <div
              key={`${line.variantId}-${idx}`}
              className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm"
            >
              <span>{line.productName}</span>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx
                          ? { ...l, quantity: Math.max(1, Number(e.target.value || 1)) }
                          : l,
                      ),
                    )
                  }
                  className="w-16 rounded border border-slate-300 px-2 py-1 text-sm"
                />
                <span>₹{(line.unitPrice * line.quantity).toFixed(2)}</span>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Valid Until
              </label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional customer estimate notes"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={lines.length === 0 || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Save Quotation
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
