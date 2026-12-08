'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface BillingConfig {
  platformLegalName: string;
  billingAddress: string | null;
  platformStateCode: string;
  platformGstin: string | null;
  hsnSacCode: string;
  gstEnabled: boolean;
  gstRatePercent: string;
  invoicePrefix: string;
  activeGateway: string;
  defaultTrialDays: number;
  gracePeriodDays: number;
}

export default function PlatformSubscriptionSettingsPage() {
  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    platformApiRequest<{ config: BillingConfig }>(
      '/platform/subscriptions/settings',
    )
      .then((res) => {
        if (active) setConfig(res.config);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load settings');
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setError(null);
    setSaved(false);
    try {
      const updated = await platformApiRequest<BillingConfig>(
        '/platform/subscriptions/settings',
        {
          method: 'PATCH',
          body: {
            platformLegalName: config.platformLegalName,
            billingAddress: config.billingAddress ?? '',
            platformStateCode: config.platformStateCode,
            platformGstin: config.platformGstin ?? '',
            hsnSacCode: config.hsnSacCode,
            gstEnabled: config.gstEnabled,
            gstRatePercent: Number(config.gstRatePercent),
            invoicePrefix: config.invoicePrefix,
            activeGateway: config.activeGateway,
            defaultTrialDays: Number(config.defaultTrialDays),
            gracePeriodDays: Number(config.gracePeriodDays),
          },
        },
      );
      setConfig(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    }
  }

  return (
    <PlatformShell
      title="Billing & GST Configuration"
      subtitle="Platform legal entity, Indian GST treatment, trial/grace policies, and active gateway"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Billing configuration saved.
        </div>
      ) : null}

      {!config ? (
        <div className="text-sm text-slate-500">Loading settings...</div>
      ) : (
        <form
          onSubmit={handleSave}
          className="grid max-w-3xl gap-4 rounded-lg border border-slate-200 bg-white p-6 sm:grid-cols-2"
        >
          <input
            value={config.platformLegalName}
            onChange={(e) =>
              setConfig({ ...config, platformLegalName: e.target.value })
            }
            placeholder="Platform Legal Name"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={config.platformGstin ?? ''}
            onChange={(e) =>
              setConfig({ ...config, platformGstin: e.target.value })
            }
            placeholder="Platform GSTIN"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={config.platformStateCode}
            onChange={(e) =>
              setConfig({ ...config, platformStateCode: e.target.value })
            }
            placeholder="State Code (e.g. 27)"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            step="0.01"
            value={config.gstRatePercent}
            onChange={(e) =>
              setConfig({ ...config, gstRatePercent: e.target.value })
            }
            placeholder="GST Rate %"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={config.activeGateway}
            onChange={(e) =>
              setConfig({ ...config, activeGateway: e.target.value })
            }
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="MOCK_SANDBOX">MOCK_SANDBOX</option>
            <option value="RAZORPAY">RAZORPAY</option>
            <option value="CASHFREE">CASHFREE</option>
          </select>
          <input
            type="number"
            value={config.gracePeriodDays}
            onChange={(e) =>
              setConfig({ ...config, gracePeriodDays: Number(e.target.value) })
            }
            placeholder="Grace Period Days"
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white sm:col-span-2"
          >
            Save Billing Settings
          </button>
        </form>
      )}
    </PlatformShell>
  );
}
