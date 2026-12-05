'use client';

import { NOTIFICATION_CATEGORIES, NOTIFICATION_CHANNELS } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Button,
  Input,
  NotificationsNav,
  Select,
} from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { notificationsApi } from '@/lib/notifications-api';

export default function NotificationPreferencesPage() {
  const queryClient = useQueryClient();
  const [channel, setChannel] = useState('IN_APP');
  const [category, setCategory] = useState('ALERT');
  const [isEnabled, setIsEnabled] = useState(true);

  const [supChannel, setSupChannel] = useState('EMAIL');
  const [supContact, setSupContact] = useState('');
  const [supReason, setSupReason] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prefsQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: () => notificationsApi.listPreferences(),
  });

  const supQuery = useQuery({
    queryKey: ['notifications', 'suppressions'],
    queryFn: () => notificationsApi.listSuppressions(),
  });

  const savePrefMutation = useMutation({
    mutationFn: () =>
      notificationsApi.upsertPreference({ channel, category, isEnabled }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Preference saved.');
      await queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save preference.');
    },
  });

  const addSupMutation = useMutation({
    mutationFn: () =>
      notificationsApi.addSuppression({
        channel: supChannel,
        contactValue: supContact,
        reason: supReason,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Contact suppressed.');
      setSupContact('');
      setSupReason('');
      await queryClient.invalidateQueries({ queryKey: ['notifications', 'suppressions'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to add suppression.');
    },
  });

  return (
    <WorkspaceShell
      title="Notification Preferences & Suppressions"
      subtitle="Manage user channel preferences and opt-out suppression list"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Preferences' },
      ]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
          <h3 className="text-sm font-semibold">My Notification Preferences</h3>
          <div className="grid grid-cols-3 gap-2">
            <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
              {NOTIFICATION_CHANNELS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {NOTIFICATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
            <Select
              value={isEnabled ? 'true' : 'false'}
              onChange={(e) => setIsEnabled(e.target.value === 'true')}
            >
              <option value="true">Enabled</option>
              <option value="false">Disabled</option>
            </Select>
          </div>
          <Button size="sm" onClick={() => savePrefMutation.mutate()}>
            Save Preference
          </Button>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {(prefsQuery.data ?? []).map((p) => (
                <tr key={p.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3">{p.channel}</td>
                  <td className="py-2 pr-3">{p.category}</td>
                  <td className="py-2 text-right">{p.isEnabled ? 'Enabled' : 'Disabled'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
          <h3 className="text-sm font-semibold">Suppression List</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Select value={supChannel} onChange={(e) => setSupChannel(e.target.value)}>
              <option value="EMAIL">EMAIL</option>
              <option value="SMS">SMS</option>
              <option value="WHATSAPP">WHATSAPP</option>
            </Select>
            <Input
              placeholder="Email or phone"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
            />
            <Input
              placeholder="Reason"
              value={supReason}
              onChange={(e) => setSupReason(e.target.value)}
            />
          </div>
          <Button
            size="sm"
            disabled={!supContact || !supReason}
            onClick={() => addSupMutation.mutate()}
          >
            Add Suppression
          </Button>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Contact</th>
                <th className="py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {(supQuery.data ?? []).map((s) => (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3">{s.channel}</td>
                  <td className="py-2 pr-3">{s.contactValue}</td>
                  <td className="py-2">{s.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}

