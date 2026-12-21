'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Barcode,
  CheckCircle2,
  CreditCard,
  Loader2,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { customersApi } from '@/lib/customers-api';
import {
  PosBarcodeLookupItem,
  SalePaymentPayload,
  salesApi,
} from '@/lib/sales-api';

interface CartLine {
  productId: string;
  variantId: string;
  batchId?: string | null;
  productName: string;
  sku: string;
  unitPrice: number;
  quantity: number;
  discountType?: 'PERCENTAGE' | 'FIXED_AMOUNT' | null;
  discountValue: number;
  gstRate: number;
  availableQuantity: number;
}

export default function PosTerminalPage() {
  const [barcodeQuery, setBarcodeQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<PosBarcodeLookupItem[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);

  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [selectedCustomerLabel, setSelectedCustomerLabel] = useState<string>('');
  const [payerCustomerId, setPayerCustomerId] = useState<string>('');
  const [wearerCustomerId, setWearerCustomerId] = useState<string>('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');

  const [cart, setCart] = useState<CartLine[]>([]);
  const [billDiscountType, setBillDiscountType] = useState<'PERCENTAGE' | 'FIXED_AMOUNT'>('PERCENTAGE');
  const [billDiscountValue, setBillDiscountValue] = useState('0');
  const [allowCreditSale, setAllowCreditSale] = useState(false);

  const [payments, setPayments] = useState<SalePaymentPayload[]>([
    { paymentMethod: 'CASH', amount: '', tenderedAmount: '' },
  ]);
  const [autoRemainderIdx, setAutoRemainderIdx] = useState<number | null>(null);
  const [additionalChargeLabel, setAdditionalChargeLabel] = useState('');
  const [additionalChargeAmount, setAdditionalChargeAmount] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<{
    id: string;
    saleNumber: string;
    invoiceId?: string;
    invoiceNumber?: string;
  } | null>(null);

  const { data: customerMatches } = useQuery({
    queryKey: ['pos', 'customers', customerSearch],
    queryFn: () => customersApi.listCustomers({ search: customerSearch, limit: 8 }),
    enabled: customerSearch.trim().length >= 2,
  });

  const handleBarcodeSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!barcodeQuery.trim()) return;
    setLookupLoading(true);
    setErrorMsg(null);
    try {
      const res = await salesApi.lookupPosBarcode(barcodeQuery.trim());
      setLookupResults(res.items);
      if (
        res.items.length === 1 &&
        (res.items[0].barcode?.toLowerCase() === barcodeQuery.trim().toLowerCase() ||
          res.items[0].sku.toLowerCase() === barcodeQuery.trim().toLowerCase())
      ) {
        addToCart(res.items[0]);
        setBarcodeQuery('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Product lookup failed');
    } finally {
      setLookupLoading(false);
    }
  };

  const addToCart = (item: PosBarcodeLookupItem) => {
    setCart((prev) => {
      const existingIdx = prev.findIndex((c) => c.variantId === item.variantId);
      if (existingIdx >= 0) {
        return prev.map((c, idx) =>
          idx === existingIdx ? { ...c, quantity: c.quantity + 1 } : c,
        );
      }
      return [
        ...prev,
        {
          productId: item.productId,
          variantId: item.variantId,
          batchId: item.batches[0]?.id ?? null,
          productName: `${item.productName} (${item.variantName})`,
          sku: item.sku,
          unitPrice: Number(item.sellingPrice || 0),
          quantity: 1,
          discountType: null,
          discountValue: 0,
          gstRate: Number(item.gstRate || 0),
          availableQuantity: Number(item.availableQuantity || 0),
        },
      ];
    });
  };

  const estimatedSubtotal = cart.reduce((sum, line) => {
    const gross = line.unitPrice * line.quantity;
    const disc =
      line.discountType === 'PERCENTAGE'
        ? (gross * line.discountValue) / 100
        : line.discountType === 'FIXED_AMOUNT'
          ? line.discountValue
          : 0;
    return sum + Math.max(0, gross - disc);
  }, 0);

  const billDiscNum = Number(billDiscountValue || 0);
  const estimatedBillDiscount =
    billDiscountType === 'PERCENTAGE'
      ? (estimatedSubtotal * billDiscNum) / 100
      : billDiscNum;
  const extraChargeNum = Math.max(0, Number(additionalChargeAmount || 0));
  const preRoundTotal = Math.max(
    0,
    estimatedSubtotal - estimatedBillDiscount + extraChargeNum,
  );
  const estimatedTotal = Math.round(preRoundTotal);
  const estimatedRoundOff = Number((estimatedTotal - preRoundTotal).toFixed(2));
  const totalEnteredPayments = payments.reduce(
    (sum, p) => sum + (Number(p.amount) > 0 ? Number(p.amount) : 0),
    0,
  );
  const remainingBalance = Math.max(
    0,
    Number((estimatedTotal - totalEnteredPayments).toFixed(2)),
  );
  const totalCashChange = payments.reduce((sum, p) => {
    if (p.paymentMethod !== 'CASH') return sum;
    const applied = Number(p.amount) || 0;
    const tendered = Number(p.tenderedAmount) || 0;
    return sum + (tendered > applied ? tendered - applied : 0);
  }, 0);

  const handlePaymentAmountChange = (idx: number, nextVal: string) => {
    setPayments((prev) => {
      const updated = prev.map((row, i) =>
        i === idx ? { ...row, amount: nextVal } : row,
      );
      if (autoRemainderIdx !== null && autoRemainderIdx !== idx && updated[autoRemainderIdx]) {
        const manualSum = updated.reduce(
          (sum, r, i) =>
            i === autoRemainderIdx ? sum : sum + Math.max(0, Number(r.amount) || 0),
          0,
        );
        const rem = Math.max(0, Number((estimatedTotal - manualSum).toFixed(2)));
        updated[autoRemainderIdx] = {
          ...updated[autoRemainderIdx],
          amount: rem > 0 ? rem.toFixed(2) : '0.00',
        };
      }
      return updated;
    });
  };

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg(null);
      if (remainingBalance > 0 && allowCreditSale && !selectedCustomerId && !payerCustomerId) {
        throw new Error('Anonymous credit sales are not permitted. Select a registered customer.');
      }
      const validPayments = payments
        .filter((p) => Number(p.amount) > 0)
        .map((p) => ({
          ...p,
          amount: Number(p.amount).toFixed(2),
          ...(p.paymentMethod === 'CASH' && Number(p.tenderedAmount) > 0
            ? { tenderedAmount: Number(p.tenderedAmount).toFixed(2) }
            : { tenderedAmount: undefined }),
        }));

      return salesApi.checkoutSale({
        saleType: 'RETAIL',
        customerId: selectedCustomerId || null,
        payerCustomerId: payerCustomerId || null,
        wearerCustomerId: wearerCustomerId || null,
        walkInName: selectedCustomerId ? null : walkInName || 'Walk-in Customer',
        walkInPhone: selectedCustomerId ? null : walkInPhone || null,
        discountType: billDiscNum > 0 ? billDiscountType : null,
        discountValue: billDiscNum,
        allowCreditSale,
        ...(extraChargeNum > 0 && additionalChargeLabel.trim()
          ? {
              additionalCharges: [
                {
                  label: additionalChargeLabel.trim(),
                  amount: extraChargeNum.toFixed(2),
                  taxable: false,
                },
              ],
            }
          : {}),
        items: cart.map((c) => ({
          productId: c.productId,
          variantId: c.variantId,
          batchId: c.batchId,
          quantity: c.quantity,
          discountType: c.discountType,
          discountValue: c.discountValue,
        })),
        payments: validPayments,
      });
    },
    onSuccess: (sale) => {
      setCompletedSale({
        id: sale.id,
        saleNumber: sale.saleNumber,
        invoiceId: sale.invoices?.[0]?.id,
        invoiceNumber: sale.invoices?.[0]?.invoiceNumber,
      });
      setCart([]);
      setPayments([{ paymentMethod: 'CASH', amount: '', tenderedAmount: '' }]);
      setAutoRemainderIdx(null);
      setAdditionalChargeLabel('');
      setAdditionalChargeAmount('');
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed');
    },
  });

  return (
    <WorkspaceShell
      title="POS Terminal"
      subtitle="Scan barcodes, bill walk-in or family customers, apply discounts, and collect split payments."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'POS Terminal' },
      ]}
    >
      <div className="space-y-6">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        {completedSale && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="font-semibold">
                  Sale {completedSale.saleNumber} completed!
                </p>
                {completedSale.invoiceNumber && (
                  <p className="text-sm text-emerald-700">
                    Invoice issued: {completedSale.invoiceNumber}
                  </p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Link
                href={`/organization/sales/${completedSale.id}`}
                className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm font-medium text-emerald-800 hover:bg-emerald-100"
              >
                View Sale
              </Link>
              {completedSale.invoiceId && (
                <Link
                  href={`/organization/sales/invoices/${completedSale.invoiceId}`}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Open Invoice
                </Link>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {/* Barcode / Product Search */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <form onSubmit={handleBarcodeSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Barcode className="pointer-events-none absolute left-3 top-2.5 h-5 w-5 text-slate-400" />
                  <input
                    type="text"
                    value={barcodeQuery}
                    onChange={(e) => setBarcodeQuery(e.target.value)}
                    placeholder="Scan barcode, enter SKU, or search product name..."
                    className="w-full rounded-lg border border-slate-300 pl-10 pr-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {lookupLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                  Lookup
                </button>
              </form>

              {lookupResults.length > 0 && (
                <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {lookupResults.map((item) => (
                    <div
                      key={item.variantId}
                      className="flex items-center justify-between p-3 hover:bg-slate-50"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {item.productName} — {item.variantName}
                        </p>
                        <p className="text-xs text-slate-500">
                          SKU: {item.sku} | Stock: {item.availableQuantity} | GST:{' '}
                          {item.gstRate ?? 0}%
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold text-slate-900">
                          ₹{Number(item.sellingPrice).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => addToCart(item)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <ShoppingCart className="h-5 w-5 text-teal-600" />
                  POS Cart ({cart.length})
                </h2>
              </div>

              {cart.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Cart is empty. Scan a barcode or search for a product above.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <th className="py-2 pr-3">Item</th>
                        <th className="py-2 px-2">Qty</th>
                        <th className="py-2 px-2">Rate (₹)</th>
                        <th className="py-2 px-2">Disc %</th>
                        <th className="py-2 pl-2 text-right">Line Est.</th>
                        <th className="py-2 pl-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cart.map((line, idx) => {
                        const gross = line.unitPrice * line.quantity;
                        const disc =
                          line.discountType === 'PERCENTAGE'
                            ? (gross * line.discountValue) / 100
                            : 0;
                        const net = Math.max(0, gross - disc);
                        return (
                          <tr key={line.variantId}>
                            <td className="py-3 pr-3">
                              <p className="font-medium text-slate-900">
                                {line.productName}
                              </p>
                              <p className="text-xs text-slate-500">
                                SKU: {line.sku} | Avail: {line.availableQuantity}
                              </p>
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                min={1}
                                value={line.quantity}
                                onChange={(e) =>
                                  setCart((prev) =>
                                    prev.map((c, i) =>
                                      i === idx
                                        ? {
                                            ...c,
                                            quantity: Math.max(
                                              1,
                                              Number(e.target.value || 1),
                                            ),
                                          }
                                        : c,
                                    ),
                                  )
                                }
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-sm"
                              />
                            </td>
                            <td className="py-3 px-2">
                              ₹{line.unitPrice.toFixed(2)}
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={line.discountValue}
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    Number(e.target.value || 0),
                                  );
                                  setCart((prev) =>
                                    prev.map((c, i) =>
                                      i === idx
                                        ? {
                                            ...c,
                                            discountType:
                                              val > 0 ? 'PERCENTAGE' : null,
                                            discountValue: val,
                                          }
                                        : c,
                                    ),
                                  );
                                }}
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-sm"
                              />
                            </td>
                            <td className="py-3 pl-2 text-right font-medium">
                              ₹{net.toFixed(2)}
                            </td>
                            <td className="py-3 pl-2 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="text-rose-500 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Customer + Payments + Checkout */}
          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <UserPlus className="h-4 w-4 text-teal-600" />
                Customer & Family Roles
              </h3>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Search Registered Customer
                </label>
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Name, phone, or customer #..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                {selectedCustomerLabel && (
                  <div className="mt-2 flex items-center justify-between rounded bg-teal-50 px-2.5 py-1.5 text-xs text-teal-900">
                    <span>Selected: {selectedCustomerLabel}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomerId('');
                        setSelectedCustomerLabel('');
                        setPayerCustomerId('');
                        setWearerCustomerId('');
                      }}
                      className="text-teal-700 underline"
                    >
                      Clear
                    </button>
                  </div>
                )}
                {customerMatches?.items && customerMatches.items.length > 0 && !selectedCustomerId && (
                  <div className="mt-1 max-h-40 overflow-y-auto rounded border border-slate-200 divide-y divide-slate-100">
                    {customerMatches.items.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomerId(c.id);
                          setPayerCustomerId(c.id);
                          setWearerCustomerId(c.id);
                          setSelectedCustomerLabel(
                            `${c.displayName} (${c.customerNumber})`,
                          );
                          setCustomerSearch('');
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50"
                      >
                        <p className="font-medium text-slate-900">{c.displayName}</p>
                        <p className="text-slate-500">
                          {c.customerNumber} {c.primaryPhone ? `• ${c.primaryPhone}` : ''}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!selectedCustomerId && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Walk-in Name
                    </label>
                    <input
                      type="text"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                      placeholder="Walk-in Customer"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">
                      Walk-in Phone
                    </label>
                    <input
                      type="text"
                      value={walkInPhone}
                      onChange={(e) => setWalkInPhone(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <CreditCard className="h-4 w-4 text-teal-600" />
                Summary & Split Payment
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Bill Discount Type
                  </label>
                  <select
                    value={billDiscountType}
                    onChange={(e) =>
                      setBillDiscountType(
                        e.target.value as 'PERCENTAGE' | 'FIXED_AMOUNT',
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED_AMOUNT">Fixed (₹)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Discount Value
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={billDiscountValue}
                    onChange={(e) => setBillDiscountValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Extra Charge Label
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Delivery / Fitting"
                    value={additionalChargeLabel}
                    onChange={(e) => setAdditionalChargeLabel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Extra Charge (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={additionalChargeAmount}
                    onChange={(e) => setAdditionalChargeAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Estimated Subtotal</span>
                  <span>₹{estimatedSubtotal.toFixed(2)}</span>
                </div>
                {estimatedBillDiscount > 0 ? (
                  <div className="flex justify-between text-slate-600 text-xs">
                    <span>Bill Discount</span>
                    <span>-₹{estimatedBillDiscount.toFixed(2)}</span>
                  </div>
                ) : null}
                {extraChargeNum > 0 ? (
                  <div className="flex justify-between text-slate-600 text-xs">
                    <span>{additionalChargeLabel || 'Additional Charge'}</span>
                    <span>+₹{extraChargeNum.toFixed(2)}</span>
                  </div>
                ) : null}
                {estimatedRoundOff !== 0 ? (
                  <div className="flex justify-between text-slate-500 text-xs">
                    <span>Round-off</span>
                    <span>{estimatedRoundOff > 0 ? '+' : ''}₹{estimatedRoundOff.toFixed(2)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between font-semibold text-slate-900 text-base pt-1 border-t border-slate-200">
                  <span>Est. Payable</span>
                  <span>₹{estimatedTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Entered Payments</span>
                  <span>₹{totalEnteredPayments.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-xs font-medium text-amber-700">
                  <span>Remaining / Credit</span>
                  <span>₹{remainingBalance.toFixed(2)}</span>
                </div>
                {totalCashChange > 0 ? (
                  <div className="flex justify-between text-xs font-semibold text-teal-700">
                    <span>Cash Change Returned</span>
                    <span>₹{totalCashChange.toFixed(2)}</span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">
                    Split Payments
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPayments((prev) => [
                        ...prev,
                        { paymentMethod: 'UPI', amount: '' },
                      ])
                    }
                    className="text-xs font-medium text-teal-600 hover:underline"
                  >
                    + Split Payment
                  </button>
                </div>

                {payments.map((p, idx) => (
                  <div key={idx} className="space-y-1 rounded border border-slate-200 p-2">
                    <div className="grid grid-cols-6 gap-1.5">
                      <select
                        value={p.paymentMethod}
                        onChange={(e) =>
                          setPayments((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    paymentMethod: e.target
                                      .value as SalePaymentPayload['paymentMethod'],
                                  }
                                : row,
                            ),
                          )
                        }
                        className="col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                      >
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="CARD">Card</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="CHEQUE">Cheque</option>
                        <option value="OTHER">Other</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder={estimatedTotal.toFixed(2)}
                        value={p.amount}
                        onChange={(e) => handlePaymentAmountChange(idx, e.target.value)}
                        className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setAutoRemainderIdx(idx === autoRemainderIdx ? null : idx);
                          if (idx !== autoRemainderIdx) {
                            const others = payments.reduce(
                              (sum, r, i) =>
                                i === idx ? sum : sum + Math.max(0, Number(r.amount) || 0),
                              0,
                            );
                            const rem = Math.max(0, Number((estimatedTotal - others).toFixed(2)));
                            setPayments((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, amount: rem.toFixed(2) } : row,
                              ),
                            );
                          }
                        }}
                        className={`rounded border px-1.5 py-1 text-[10px] ${
                          autoRemainderIdx === idx
                            ? 'border-teal-600 bg-teal-50 text-teal-700 font-semibold'
                            : 'border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {autoRemainderIdx === idx ? 'Auto Rem' : 'Auto'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPayments((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, amount: estimatedTotal.toFixed(2) }
                                : row,
                            ),
                          )
                        }
                        className="rounded border border-slate-300 px-1.5 py-1 text-[10px] hover:bg-slate-100"
                      >
                        Full
                      </button>
                    </div>
                    {p.paymentMethod === 'CASH' ? (
                      <div className="flex items-center gap-2 text-[11px] text-slate-600">
                        <span>Cash Tendered:</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder="Cash received"
                          value={p.tenderedAmount ?? ''}
                          onChange={(e) =>
                            setPayments((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, tenderedAmount: e.target.value }
                                  : row,
                              ),
                            )
                          }
                          className="w-28 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                        {Number(p.tenderedAmount) > (Number(p.amount) || 0) ? (
                          <span className="font-medium text-teal-700">
                            Change: ₹
                            {(
                              Number(p.tenderedAmount) - (Number(p.amount) || 0)
                            ).toFixed(2)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={allowCreditSale}
                  onChange={(e) => setAllowCreditSale(e.target.checked)}
                />
                Allow partial payment / customer credit balance
              </label>

              <button
                type="button"
                disabled={cart.length === 0 || checkoutMutation.isPending}
                onClick={() => checkoutMutation.mutate()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {checkoutMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Complete Checkout & Issue Invoice
              </button>
            </div>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
