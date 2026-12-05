'use client';

import { DEPRECIATION_METHODS } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function FixedAssetsPage() {
  const queryClient = useQueryClient();
  const [catName, setCatName] = useState('');
  const [catMethod, setCatMethod] = useState<string>('STRAIGHT_LINE');
  const [catLife, setCatLife] = useState('5');

  const [categoryId, setCategoryId] = useState('');
  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [acqDate, setAcqDate] = useState('2026-04-01');
  const [purchaseValue, setPurchaseValue] = useState('');
  const [residualValue, setResidualValue] = useState('0');
  const [depDate, setDepDate] = useState('2026-04-30');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const catsQuery = useQuery({
    queryKey: ['accounting', 'asset-categories'],
    queryFn: () => accountingApi.listAssetCategories(),
  });

  const assetsQuery = useQuery({
    queryKey: ['accounting', 'fixed-assets'],
    queryFn: () => accountingApi.listAssets(),
  });

  const createCatMutation = useMutation({
    mutationFn: () =>
      accountingApi.createAssetCategory({
        name: catName,
        depreciationMethod: catMethod,
        usefulLifeYears: Number(catLife || 5),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Asset category created.');
      setCatName('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'asset-categories'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create category.');
    },
  });

  const createAssetMutation = useMutation({
    mutationFn: () =>
      accountingApi.createAsset({
        categoryId,
        assetCode,
        name: assetName,
        acquisitionDate: acqDate,
        purchaseValue: Number(purchaseValue || 0),
        residualValue: Number(residualValue || 0),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Fixed asset registered.');
      setAssetCode('');
      setAssetName('');
      setPurchaseValue('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'fixed-assets'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to register asset.');
    },
  });

  const runDepMutation = useMutation({
    mutationFn: () => accountingApi.runDepreciation(depDate),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(
        `Posted depreciation voucher ${res.voucherNumber} for ${res.assetsDepreciated} asset(s): ${formatInr(res.totalDepreciation)}.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['accounting'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Depreciation run failed.');
    },
  });

  return (
    <WorkspaceShell
      title="Fixed Assets & Depreciation"
      subtitle="Optometry equipment, store fixtures & automated monthly depreciation"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Fixed Assets' }]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Run monthly SLM/WDV depreciation and auto-post a balanced DEPRECIATION voucher.
        </div>
        <div className="flex items-center gap-2">
          <Input type="date" value={depDate} onChange={(e) => setDepDate(e.target.value)} className="w-40" />
          <Button size="sm" onClick={() => runDepMutation.mutate()} disabled={runDepMutation.isPending}>
            Run Depreciation
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
          <h3 className="text-sm font-semibold mb-3">Asset Register</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Asset Name</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3 text-right">Purchase Value</th>
                <th className="py-2 pr-3 text-right">Accum. Dep.</th>
                <th className="py-2 text-right">Net Book Value</th>
              </tr>
            </thead>
            <tbody>
              {(assetsQuery.data ?? []).map((a) => (
                <tr key={a.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{a.assetCode}</td>
                  <td className="py-2 pr-3 font-medium">{a.name}</td>
                  <td className="py-2 pr-3">{a.category.name}</td>
                  <td className="py-2 pr-3 text-right">{formatInr(a.purchaseValue)}</td>
                  <td className="py-2 pr-3 text-right">{formatInr(a.accumulatedDepreciation)}</td>
                  <td className="py-2 text-right font-semibold">{formatInr(a.netBookValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
            <h3 className="text-sm font-semibold">New Asset Category</h3>
            <Input placeholder="Category Name" value={catName} onChange={(e) => setCatName(e.target.value)} />
            <Select value={catMethod} onChange={(e) => setCatMethod(e.target.value)}>
              {DEPRECIATION_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </Select>
            <Input
              type="number"
              placeholder="Useful Life (Years)"
              value={catLife}
              onChange={(e) => setCatLife(e.target.value)}
            />
            <Button
              size="sm"
              className="w-full"
              onClick={() => createCatMutation.mutate()}
              disabled={!catName || createCatMutation.isPending}
            >
              Add Category
            </Button>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
            <h3 className="text-sm font-semibold">Register Fixed Asset</h3>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Select category...</option>
              {(catsQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
            <Input placeholder="Asset Code (e.g. EQ-001)" value={assetCode} onChange={(e) => setAssetCode(e.target.value)} />
            <Input placeholder="Asset Name" value={assetName} onChange={(e) => setAssetName(e.target.value)} />
            <Input type="date" value={acqDate} onChange={(e) => setAcqDate(e.target.value)} />
            <Input type="number" placeholder="Purchase Value" value={purchaseValue} onChange={(e) => setPurchaseValue(e.target.value)} />
            <Input type="number" placeholder="Residual Value" value={residualValue} onChange={(e) => setResidualValue(e.target.value)} />
            <Button
              size="sm"
              className="w-full"
              onClick={() => createAssetMutation.mutate()}
              disabled={!categoryId || !assetCode || !assetName || !purchaseValue || createAssetMutation.isPending}
            >
              Register Asset
            </Button>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
