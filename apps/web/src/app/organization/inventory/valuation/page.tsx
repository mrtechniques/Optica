'use client';

import { useQuery } from '@tanstack/react-query';
import { IndianRupee, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function InventoryValuationPage() {
  const [branchId, setBranchId] = useState('');

  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['inventory', 'valuation', branchId],
    queryFn: () => inventoryApi.getValuation(branchId || undefined),
  });

  return (
    <WorkspaceShell
      title="Inventory Valuation"
      subtitle="Weighted Average Cost (WAC) valuation by branch and consolidated organization total."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Valuation' },
      ]}
      actions={
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
        >
          <option value="">All Authorized Branches</option>
          {(orgBranches?.branches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>
      }
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Valuation Method
          </div>
          <div className="mt-2 text-lg font-bold text-slate-900">
            {data?.valuationMethod ?? 'WEIGHTED_AVERAGE_COST'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Total Authorized Units
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-teal-700" />
            ) : (
              data?.organizationTotalUnits ?? '0'
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-5 shadow-sm">
          <div className="text-xs font-medium text-teal-800">
            Consolidated Stock Value
          </div>
          <div className="mt-2 flex items-center gap-1 text-2xl font-bold text-teal-900">
            <IndianRupee className="h-5 w-5" />
            {data?.organizationTotalValuation ?? '0.00'}
          </div>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data?.branches ?? []).map((b) => (
          <div
            key={b.branch.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="text-xs text-slate-500">{b.branch.code}</div>
            <div className="text-sm font-semibold text-slate-900">
              {b.branch.name}
            </div>
            <div className="mt-2 flex justify-between text-xs text-slate-600">
              <span>{b.skuCount} SKUs</span>
              <span>{b.totalUnits} units</span>
            </div>
            <div className="mt-1 text-base font-bold text-teal-800">
              ₹{b.totalValuation}
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-900">
          SKU Valuation Breakdown
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Product / SKU</th>
                <th className="px-4 py-3">On Hand</th>
                <th className="px-4 py-3">Avg Unit Cost</th>
                <th className="px-4 py-3 text-right">Total Valuation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.items ?? []).map((row) => (
                <tr key={row.id}>
                  <td className="px-4 py-3 text-xs font-medium text-slate-700">
                    {row.branch.code}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">
                      {row.variant.product.name}
                    </div>
                    <div className="font-mono text-xs text-slate-500">
                      {row.variant.sku}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">{row.quantityOnHand}</td>
                  <td className="px-4 py-3 text-xs">₹{row.averageUnitCost}</td>
                  <td className="px-4 py-3 text-right font-semibold text-slate-900">
                    ₹{row.totalValuation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
