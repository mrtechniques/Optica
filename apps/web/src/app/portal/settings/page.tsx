'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface Prefs {
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
}

export default function PortalSettingsPage() {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<Prefs>('/portal/notification-preferences')
      .then((res) => {
        if (active) setPrefs(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load preferences',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!prefs) return;
    setSaved(false);
    await portalApiRequest('/portal/notification-preferences', {
      method: 'PATCH',
      body: prefs,
    });
    setSaved(true);
  }

  return (
    <PortalShell title="Communication Preferences">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {saved ? (
        <div className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          Preferences saved.
        </div>
      ) : null}

      {!prefs ? (
        <div className="text-sm text-slate-500">Loading preferences...</div>
      ) : (
        <form
          onSubmit={handleSave}
          className="max-w-md space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm"
        >
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={prefs.emailEnabled}
              onChange={(e) =>
                setPrefs({ ...prefs, emailEnabled: e.target.checked })
              }
            />
            <span>Email Notifications</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={prefs.smsEnabled}
              onChange={(e) =>
                setPrefs({ ...prefs, smsEnabled: e.target.checked })
              }
            />
            <span>SMS Notifications</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={prefs.whatsappEnabled}
              onChange={(e) =>
                setPrefs({ ...prefs, whatsappEnabled: e.target.checked })
              }
            />
            <span>WhatsApp Notifications</span>
          </label>
          <button
            type="submit"
            className="w-full rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Save Preferences
          </button>
        </form>
      )}
    </PortalShell>
  );
}
