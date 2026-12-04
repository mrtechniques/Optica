'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

function QuotationDetailInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: quotation, isLoading, error } = useQuery({
    queryKey: ['sales', 'quotation', id],
    queryFn: () => salesApi.getQuotation(id),
    enabled: Boolean(id),
  });

  const convertMutation = useMutation({
    mutationFn: () => salesApi.convertQuotation(id),
    onSuccess: (sale) => {
      router.push(`/organization/sales/${sale.id}`);
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : 'Failed to convert quotation',
      );
    },
  });

  return (
    <WorkspaceShell
      title={
        quotation ? `Quotation ${quotation.quotationNumber}` : 'Quotation Detail'
      }
      subtitle="Review quoted items and convert accepted estimates into sales."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Quotations', href: '/organization/sales/quotations' },
        { label: quotation?.quotationNumber ?? 'Detail' },
      ]}
      actions={
        quotation && quotation.status !== 'CONVERTED' ? (
          <button
            type="button"
            disabled={convertMutation.isPending}
            onClick={() => convertMutation.mutate()}
            className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Convert to Sale
          </button>
        ) : quotation?.convertedSale ? (
          <Link
            href={`/organization/sales/${quotation.convertedSale.id}`}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            View Sale {quotation.convertedSale.saleNumber}
          </Link>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error ? error.message : 'Unable to load quotation')
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          quotation && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-slate-500">Status</p>
                  <p className="font-semibold text-slate-900">
                    {quotation.status}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Grand Total</p>
                  <p className="text-lg font-bold text-slate-900">
                    ₹{Number(quotation.grandTotal).toFixed(2)}
                  </p>
                </div>
              </div>

              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2">Product</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 text-right">Tax</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quotation.items.map((item) => (
                    <tr key={String(item.id)}>
                      <td className="py-2.5">
                        {String(item.productNameSnapshot)}
                      </td>
                      <td className="py-2.5 text-right">
                        {String(item.quantity)}
                      </td>
                      <td className="py-2.5 text-right">
                        ₹{Number(item.unitPrice).toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right">
                        ₹{Number(item.taxAmount).toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right font-medium">
                        ₹{Number(item.lineTotal).toFixed(2)}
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

export default function QuotationDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <QuotationDetailInner />
    </Suspense>
  );
}
