'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface PlatformSettingsData {
  platformName: string;
  supportEmail: string;
  supportPhone: string | null;
  defaultTimezone: string;
  defaultCurrency: string;
  defaultTrialDays: number;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  allowSelfOnboarding: boolean;
  supportSessionMaxMin: number;
}

export default function PlatformSettingsPage() {
  const [form, setForm] = useState<PlatformSettingsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    platformApiRequest<PlatformSettingsData>('/platform/settings')
      .then(setForm)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const updated = await platformApiRequest<PlatformSettingsData>(
        '/platform/settings',
        {
          method: 'PATCH',
          body: {
            platformName: form.platformName,
            supportEmail: form.supportEmail,
            supportPhone: form.supportPhone ?? '',
            defaultTimezone: form.defaultTimezone,
            defaultCurrency: form.defaultCurrency,
            defaultTrialDays: Number(form.defaultTrialDays),
            maintenanceMode: form.maintenanceMode,
            maintenanceMessage: form.maintenanceMessage ?? '',
            allowSelfOnboarding: form.allowSelfOnboarding,
            supportSessionMaxMin: Number(form.supportSessionMaxMin),
          },
        },
      );
      setForm(updated);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PlatformShell
      title="Platform Settings"
      subtitle="Global SaaS defaults, maintenance controls, and support session limits"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Platform settings saved successfully.
        </div>
      ) : null}

      {!form ? (
        <div className="text-sm text-slate-500">Loading settings...</div>
      ) : (
        <form
          onSubmit={handleSave}
          className="grid max-w-3xl gap-4 rounded-lg border border-slate-200 bg-white p-6 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Platform Name
            </label>
            <input
              value={form.platformName}
              onChange={(e) => setForm({ ...form, platformName: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Support Email
            </label>
            <input
              type="email"
              value={form.supportEmail}
              onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Default Trial Days
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={form.defaultTrialDays}
              onChange={(e) =>
                setForm({ ...form, defaultTrialDays: Number(e.target.value) })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Max Support Session (Minutes)
            </label>
            <input
              type="number"
              min={5}
              max={480}
              value={form.supportSessionMaxMin}
              onChange={(e) =>
                setForm({ ...form, supportSessionMaxMin: Number(e.target.value) })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.allowSelfOnboarding}
              onChange={(e) =>
                setForm({ ...form, allowSelfOnboarding: e.target.checked })
              }
            />
            <span>Allow Self Onboarding</span>
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.maintenanceMode}
              onChange={(e) =>
                setForm({ ...form, maintenanceMode: e.target.checked })
              }
            />
            <span className="font-medium text-amber-700">Maintenance Mode</span>
          </label>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Maintenance Banner Message
            </label>
            <input
              value={form.maintenanceMessage ?? ''}
              onChange={(e) =>
                setForm({ ...form, maintenanceMessage: e.target.value })
              }
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}
    </PlatformShell>
  );
}
