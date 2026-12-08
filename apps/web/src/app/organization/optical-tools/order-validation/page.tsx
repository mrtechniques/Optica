'use client';

import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function OrderValidationPage() {
  const [orderId, setOrderId] = useState('');
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function validateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!orderId.trim()) {
      setError('Enter a Spectacle Order UUID to validate.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest(`/optical-tools/orders/${encodeURIComponent(orderId.trim())}/validate`, {
        method: 'POST',
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order validation failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <WorkspaceShell title="Spectacle Order Optical Validation">
      <div className="max-w-2xl space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={validateOrder}
          className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:flex-row"
        >
          <input
            type="text"
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            placeholder="Spectacle Order UUID"
            className="flex-1 rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? 'Validating...' : 'Validate Order'}
          </button>
        </form>
        {result ? (
          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 text-xs">
            {JSON.stringify(result, null, 2)}
          </pre>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
