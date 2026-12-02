'use client';

import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import {
  customersApi,
  type ImportPreviewResponse,
} from '@/lib/customers-api';

const SAMPLE_CSV = `firstName,lastName,primaryPhone,email,category,city,state,postalCode
Aarav,Rao,9845011223,aarav.rao@example.com,REGULAR,Mangalore,Karnataka,575001
Meera,Kamath,9880112233,,VIP,Udupi,Karnataka,576101`;

export default function CustomerImportPage() {
  const [fileName, setFileName] = useState('customers-import.csv');
  const [csvContent, setCsvContent] = useState(SAMPLE_CSV);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: () =>
      customersApi.previewImport({
        fileName: fileName.trim() || 'customers-import.csv',
        csvContent,
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setPreview(res);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to validate CSV import.',
      );
    },
  });

  const confirmMutation = useMutation({
    mutationFn: (jobId: string) =>
      customersApi.confirmImport(jobId, {
        skipDuplicates,
        defaultSource: 'CSV_IMPORT',
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setPreview(res);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to complete customer import.',
      );
    },
  });

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvContent(typeof reader.result === 'string' ? reader.result : '');
      setPreview(null);
    };
    reader.readAsText(file);
  };

  return (
    <WorkspaceShell
      title="Import Customers (CSV)"
      subtitle="Upload CSV data, validate rows, review duplicates, and safely import into your organization"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Customers', href: '/organization/customers' },
        { label: 'Import CSV' },
      ]}
      actions={
        <Link
          href="/organization/customers"
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to Directory
        </Link>
      }
    >
      <div className="space-y-6">
        {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-[#0f2942]" />
              <h2 className="text-sm font-semibold text-slate-900">
                1. Upload or Paste CSV
              </h2>
            </div>
            <label className="cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
              Choose CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <TextInput
              label="Batch File Name"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
            <div className="md:col-span-2 flex items-end pb-1">
              <p className="text-[11px] text-slate-500">
                Supported columns: <code>firstName</code>,{' '}
                <code>lastName</code>, <code>primaryPhone</code>,{' '}
                <code>secondaryPhone</code>, <code>email</code>,{' '}
                <code>category</code>, <code>source</code>,{' '}
                <code>addressLine1</code>, <code>city</code>, <code>state</code>,{' '}
                <code>postalCode</code>.
              </p>
            </div>
          </div>

          <textarea
            rows={8}
            value={csvContent}
            onChange={(e) => {
              setCsvContent(e.target.value);
              setPreview(null);
            }}
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-[#0f2942] focus:outline-none"
          />

          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={previewMutation.isPending || !csvContent.trim()}
              onClick={() => previewMutation.mutate()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              {previewMutation.isPending
                ? 'Validating Rows...'
                : 'Validate & Preview Import'}
            </button>
          </div>
        </div>

        {preview ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  2. Import Validation Preview ({preview.status})
                </h2>
                <p className="text-xs text-slate-500">
                  Job ID: <span className="font-mono">{preview.jobId}</span>
                </p>
              </div>
              {preview.status === 'PREVIEW' ? (
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                    />
                    <span>Skip duplicate contact rows</span>
                  </label>
                  <button
                    type="button"
                    disabled={confirmMutation.isPending}
                    onClick={() => confirmMutation.mutate(preview.jobId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {confirmMutation.isPending
                      ? 'Importing...'
                      : 'Confirm & Import Rows'}
                  </button>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-slate-500">Total Rows</div>
                <div className="text-lg font-bold text-slate-900">
                  {preview.totalRows}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                <div className="text-emerald-700">Valid</div>
                <div className="text-lg font-bold text-emerald-900">
                  {preview.validRows}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3">
                <div className="text-amber-700">Duplicates</div>
                <div className="text-lg font-bold text-amber-900">
                  {preview.duplicateRows}
                </div>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/40 p-3">
                <div className="text-red-700">Errors</div>
                <div className="text-lg font-bold text-red-900">
                  {preview.errorRows}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-slate-500">Imported</div>
                <div className="text-lg font-bold text-slate-900">
                  {preview.importedRows ?? 0}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <div className="text-slate-500">Skipped</div>
                <div className="text-lg font-bold text-slate-900">
                  {preview.skippedRows ?? 0}
                </div>
              </div>
            </div>

            {preview.previewRows && preview.previewRows.length > 0 ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Name / Phone</th>
                      <th className="px-3 py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.previewRows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              row.status === 'VALID'
                                ? 'bg-emerald-50 text-emerald-700'
                                : row.status === 'DUPLICATE'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          {row.raw.firstName || row.raw.first_name || '—'}{' '}
                          {row.raw.lastName || row.raw.last_name || ''} ·{' '}
                          {row.raw.primaryPhone || row.raw.phone || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {row.errors.length > 0
                            ? row.errors.join('; ')
                            : row.duplicateMatches.length > 0
                              ? row.duplicateMatches
                                  .map(
                                    (m) =>
                                      `${m.displayName} (${m.reasons.join(', ')})`,
                                  )
                                  .join('; ')
                              : 'Ready to import'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
