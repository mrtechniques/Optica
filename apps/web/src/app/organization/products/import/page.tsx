'use client';

import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';

const SAMPLE_CSV = `name,productType,sku,variantName,purchaseCost,sellingPrice,mrp,hsnCode,gstRate,taxCategory,inventoryUnit
Ray-Ban Aviator Classic,SPECTACLE_FRAME,RB-3025-GLD-58,Gold / 58mm,3500.00,6990.00,7490.00,90031900,12.00,TAXABLE_GST,PIECE
Essilor Crizal SV 1.60,OPHTHALMIC_LENS,ESS-SV160-CRZ,1.60 Crizal Prevencia,1100.00,2950.00,3200.00,90015000,12.00,TAXABLE_GST,PAIR`;

export default function ImportProductsPage() {
  const [fileName, setFileName] = useState('catalog-import.csv');
  const [csvContent, setCsvContent] = useState(SAMPLE_CSV);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Awaited<
    ReturnType<typeof catalogApi.previewImport>
  > | null>(null);
  const [confirmed, setConfirmed] = useState<Awaited<
    ReturnType<typeof catalogApi.confirmImport>
  > | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setCsvContent(await file.text());
    setPreview(null);
    setConfirmed(null);
  }

  async function handlePreview(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setConfirmed(null);
    setPreviewBusy(true);
    try {
      const res = await catalogApi.previewImport({ fileName, csvContent });
      setPreview(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to validate CSV import',
      );
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleConfirm() {
    if (!preview) return;
    setError('');
    setConfirmBusy(true);
    try {
      const res = await catalogApi.confirmImport(preview.jobId, {
        skipDuplicates,
      });
      setConfirmed(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to confirm product import',
      );
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Bulk Import Products (CSV)"
      subtitle="Upload or paste optical catalogue CSV rows, preview duplicate SKUs and validation errors, then confirm import."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products', href: '/organization/products' },
        { label: 'Import CSV' },
      ]}
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {confirmed ? (
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            Import completed: {confirmed.importedRows} created,{' '}
            {confirmed.skippedRows} skipped.
          </div>
          <div className="mt-2">
            <Link
              href="/organization/products"
              className="font-medium text-emerald-800 underline"
            >
              Return to Product Catalogue
            </Link>
          </div>
        </div>
      ) : null}

      <form
        onSubmit={handlePreview}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
            <FileSpreadsheet className="h-4 w-4 text-teal-700" />
            Choose CSV File ({fileName})
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
          <button
            type="submit"
            disabled={previewBusy || !csvContent.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {previewBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            Validate &amp; Preview
          </button>
        </div>

        <textarea
          rows={8}
          value={csvContent}
          onChange={(e) => {
            setCsvContent(e.target.value);
            setPreview(null);
            setConfirmed(null);
          }}
          className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs text-slate-800 focus:border-teal-600 focus:outline-none"
        />
      </form>

      {preview ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-4 text-sm">
              <span>
                Total: <strong>{preview.totalRows}</strong>
              </span>
              <span className="text-emerald-700">
                Valid: <strong>{preview.validRows}</strong>
              </span>
              <span className="text-amber-700">
                Duplicates: <strong>{preview.duplicateRows}</strong>
              </span>
              <span className="text-rose-700">
                Errors: <strong>{preview.errorRows}</strong>
              </span>
            </div>

            {!confirmed && preview.validRows > 0 ? (
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  Skip duplicates
                </label>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={confirmBusy}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {confirmBusy ? 'Importing...' : 'Confirm Import'}
                </button>
              </div>
            ) : null}
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Name / SKU</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Messages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(preview.previewRows ?? []).map((row) => (
                  <tr key={row.rowNumber}>
                    <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900">
                        {row.raw.name || '—'}
                      </div>
                      <div className="font-mono text-slate-500">
                        {row.raw.sku || 'auto'} • {row.raw.productType}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          row.status === 'VALID'
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.status === 'DUPLICATE'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {row.duplicateReason || row.errors.join('; ') || 'Ready'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
