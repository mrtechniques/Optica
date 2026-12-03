'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { SUPPLIER_INVOICE_STATUSES } from '@optica/validators';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Plus } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { procurementApi, suppliersApi } from '@/lib/procurement-api';

export default function SupplierInvoicesPage() {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newBranchId, setNewBranchId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [poId, setPoId] = useState('');
  const [grnId, setGrnId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [taxable, setTaxable] = useState('');
  const [tax, setTax] = useState('0.00');
  const [grandTotal, setGrandTotal] = useState('');
  const [docRef, setDocRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data: suppliersPage } = useQuery({
    queryKey: ['suppliers', 'for-invoices'],
    queryFn: () => suppliersApi.list({ limit: 100 }),
  });
  const { data: posPage } = useQuery({
    queryKey: ['procurement', 'pos-for-invoices', supplierId],
    queryFn: () =>
      procurementApi.listPurchaseOrders({
        supplierId: supplierId || undefined,
        limit: 100,
      }),
    enabled: Boolean(supplierId),
  });
  const { data: grnsPage } = useQuery({
    queryKey: ['procurement', 'grns-for-invoices', supplierId],
    queryFn: () =>
      procurementApi.listGrns({
        supplierId: supplierId || undefined,
        limit: 100,
      }),
    enabled: Boolean(supplierId),
  });

  const { data: invoicesPage, isLoading } = useQuery({
    queryKey: ['procurement', 'invoices', branchId, status],
    queryFn: () =>
      procurementApi.listInvoices({
        branchId: branchId || undefined,
        status: status || undefined,
        limit: 50,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canManage =
    context?.isOwner ||
    permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_MANAGE_SUPPLIER_INVOICES);

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await procurementApi.createInvoice({
        branchId: newBranchId || context?.activeBranchId || undefined,
        supplierId,
        purchaseOrderId: poId || undefined,
        grnId: grnId || undefined,
        supplierInvoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        dueDate: dueDate || undefined,
        taxableAmount: taxable.trim(),
        taxAmount: tax.trim() || '0.00',
        grandTotal: grandTotal.trim(),
        documentReference: docRef.trim() || undefined,
      });
      setInvoiceNumber('');
      setTaxable('');
      setGrandTotal('');
      setDocRef('');
      setShowCreate(false);
      setSuccess('Supplier invoice recorded.');
      await queryClient.invalidateQueries({ queryKey: ['procurement'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to record supplier invoice',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(id: string) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await procurementApi.verifyInvoice(id);
      setSuccess(
        'Invoice verified and marked READY_FOR_POSTING for Accounting integration.',
      );
      await queryClient.invalidateQueries({ queryKey: ['procurement'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Verification failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Supplier Invoice Records"
      subtitle="Capture vendor invoice numbers, tax totals, and PO/GRN links with clean Accounting & Finance handoff."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'Supplier Invoices' },
      ]}
      actions={
        canManage ? (
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setNewBranchId(context?.activeBranchId ?? '');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Invoice
          </button>
        ) : null
      }
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {showCreate ? (
        <form
          onSubmit={handleCreateInvoice}
          className="mb-6 rounded-2xl border border-teal-200 bg-white p-5 shadow-sm"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Branch *
              </label>
              <select
                value={newBranchId || context?.activeBranchId || ''}
                onChange={(e) => setNewBranchId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select branch</option>
                {(orgBranches?.branches ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Supplier *
              </label>
              <select
                value={supplierId}
                onChange={(e) => {
                  setSupplierId(e.target.value);
                  setPoId('');
                  setGrnId('');
                }}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select supplier</option>
                {(suppliersPage?.items ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.supplierName}
                  </option>
                ))}
              </select>
            </div>
            <TextInput
              label="Supplier Invoice # *"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              required
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Purchase Order (optional)
              </label>
              <select
                value={poId}
                onChange={(e) => setPoId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {(posPage?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.purchaseOrderNumber}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                GRN (optional)
              </label>
              <select
                value={grnId}
                onChange={(e) => setGrnId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {(grnsPage?.items ?? []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.grnNumber}
                  </option>
                ))}
              </select>
            </div>
            <TextInput
              label="Invoice Date *"
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              required
            />
            <TextInput
              label="Due Date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            <TextInput
              label="Taxable Amount *"
              value={taxable}
              onChange={(e) => setTaxable(e.target.value)}
              required
            />
            <TextInput
              label="Tax Amount"
              value={tax}
              onChange={(e) => setTax(e.target.value)}
            />
            <TextInput
              label="Grand Total *"
              value={grandTotal}
              onChange={(e) => setGrandTotal(e.target.value)}
              required
            />
            <TextInput
              label="Document Ref / URL"
              value={docRef}
              onChange={(e) => setDocRef(e.target.value)}
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white"
            >
              {busy ? 'Saving...' : 'Save Invoice Record'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Authorized Branches</option>
          {(orgBranches?.branches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {SUPPLIER_INVOICE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Vendor Invoice #</th>
                <th className="px-4 py-3">Supplier &amp; Branch</th>
                <th className="px-4 py-3">PO / GRN</th>
                <th className="px-4 py-3">Taxable / Tax / Total</th>
                <th className="px-4 py-3">Status &amp; Accounting</th>
                {canManage ? <th className="px-4 py-3 text-right">Action</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading invoices...
                  </td>
                </tr>
              ) : (invoicesPage?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No supplier invoices recorded yet.
                  </td>
                </tr>
              ) : (
                invoicesPage?.items.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {inv.supplierInvoiceNumber}
                      </div>
                      <div className="text-xs text-slate-500">
                        {new Date(inv.invoiceDate).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-900">
                        {inv.supplier.supplierName}
                      </div>
                      <div className="text-slate-500">{inv.branch.name}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {inv.purchaseOrder?.purchaseOrderNumber ?? '—'} /{' '}
                      {inv.grn?.grnNumber ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>
                        ₹{inv.taxableAmount} + ₹{inv.taxAmount}
                      </div>
                      <div className="font-semibold text-slate-900">
                        ₹{inv.grandTotal}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                        {inv.status}
                      </span>
                      <div className="mt-1 font-mono text-[11px] text-slate-500">
                        {inv.accountingExportStatus}
                      </div>
                    </td>
                    {canManage ? (
                      <td className="px-4 py-3 text-right">
                        {inv.status === 'RECORDED' ||
                        inv.status === 'DISPUTED' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleVerify(inv.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Verify
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
