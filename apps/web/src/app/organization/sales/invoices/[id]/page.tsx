'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Printer } from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

function InvoiceDetailInner() {
  const { id } = useParams<{ id: string }>();

  const { data: invoice, isLoading, error } = useQuery({
    queryKey: ['sales', 'invoice', id],
    queryFn: () => salesApi.getInvoice(id),
    enabled: Boolean(id),
  });

  const seller = (invoice?.sellerSnapshot ?? {}) as Record<string, unknown>;
  const buyer = (invoice?.buyerSnapshot ?? {}) as Record<string, unknown>;
  const items = (invoice?.lineItemsSnapshot ?? []) as Array<
    Record<string, unknown>
  >;

  return (
    <WorkspaceShell
      title={invoice ? `Invoice ${invoice.invoiceNumber}` : 'Invoice Detail'}
      subtitle="Immutable GST / Non-GST invoice snapshot."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Invoices', href: '/organization/sales/invoices' },
        { label: invoice?.invoiceNumber ?? 'Detail' },
      ]}
      actions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          Print
        </button>
      }
    >
      <div className="space-y-6">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Unable to load invoice'
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          invoice && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
              <div className="flex flex-wrap justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {String(seller.organizationName ?? 'OPTICA')}
                  </h2>
                  <p className="text-sm text-slate-600">
                    {String(seller.branchName ?? '')}
                  </p>
                  {Boolean(seller.gstin) && (
                    <p className="text-xs text-slate-500">
                      GSTIN: {String(seller.gstin)}
                    </p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-teal-700">
                    {invoice.invoiceType}
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {invoice.invoiceNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    FY {invoice.financialYear} •{' '}
                    {invoice.issuedAt.slice(0, 10)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <p className="text-xs font-medium uppercase text-slate-500">
                    Billed To
                  </p>
                  <p className="font-semibold text-slate-900">
                    {String(
                      buyer.displayName ??
                        buyer.walkInName ??
                        'Walk-in Customer',
                    )}
                  </p>
                  {Boolean(buyer.phone) && (
                    <p className="text-slate-600">{String(buyer.phone)}</p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-medium uppercase text-slate-500">
                    Tax Summary
                  </p>
                  <p className="text-slate-700">
                    Taxable: ₹{Number(invoice.taxableAmount).toFixed(2)}
                  </p>
                  {invoice.isGstInvoice && (
                    <p className="text-xs text-slate-500">
                      CGST ₹{Number(invoice.cgstAmount).toFixed(2)} • SGST ₹
                      {Number(invoice.sgstAmount).toFixed(2)} • IGST ₹
                      {Number(invoice.igstAmount).toFixed(2)}
                    </p>
                  )}
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    Grand Total: ₹{Number(invoice.grandTotal).toFixed(2)}
                  </p>
                </div>
              </div>

              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 text-right">Taxable</th>
                    <th className="py-2 text-right">Tax</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5">
                        {String(item.productName ?? '')}
                      </td>
                      <td className="py-2.5 text-right">
                        {String(item.quantity ?? 1)}
                      </td>
                      <td className="py-2.5 text-right">
                        ₹{Number(item.unitPrice ?? 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right">
                        ₹{Number(item.taxableAmount ?? 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right">
                        ₹{Number(item.taxAmount ?? 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right font-medium">
                        ₹{Number(item.lineTotal ?? 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function InvoiceDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <InvoiceDetailInner />
    </Suspense>
  );
}
