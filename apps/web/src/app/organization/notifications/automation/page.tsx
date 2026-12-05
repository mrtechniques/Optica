'use client';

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

export default function AutomationRulesPage() {
  const queryClient = useQueryClient();
  const [eventKey, setEventKey] = useState('clinic.appointment_reminder');
  const [name, setName] = useState('Appointment Reminder (2h before)');
  const [category, setCategory] = useState('REMINDER');
  const [leadTimeMinutes, setLeadTimeMinutes] = useState('120');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rulesQuery = useQuery({
    queryKey: ['notifications', 'automation-rules'],
    queryFn: () => notificationsApi.listAutomationRules(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      notificationsApi.upsertAutomationRule({
        eventKey,
        name,
        category,
        channels: ['SMS', 'WHATSAPP'],
        isEnabled: true,
        leadTimeMinutes: Number(leadTimeMinutes || 0),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Automation rule saved.');
      await queryClient.invalidateQueries({ queryKey: ['notifications', 'automation-rules'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Save failed.');
    },
  });

  return (
    <WorkspaceShell
      title="Notification Automation Rules"
      subtitle="Configure event-to-channel mappings and reminder lead times"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Automation' },
      ]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Event Key</th>
                <th className="py-2 pr-3">Rule</th>
                <th className="py-2 pr-3">Channels</th>
                <th className="py-2 pr-3">Lead (min)</th>
                <th className="py-2 text-right">Enabled</th>
              </tr>
            </thead>
            <tbody>
              {(rulesQuery.data ?? []).map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{r.eventKey}</td>
                  <td className="py-2 pr-3 font-medium">{r.name}</td>
                  <td className="py-2 pr-3">{r.channels.join(', ')}</td>
                  <td className="py-2 pr-3">{r.leadTimeMinutes}</td>
                  <td className="py-2 text-right">{r.isEnabled ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 h-fit">
          <h3 className="text-sm font-semibold">Upsert Automation Rule</h3>
          <Input value={eventKey} onChange={(e) => setEventKey(e.target.value)} placeholder="Event Key" />
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Rule Name" />
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="TRANSACTIONAL">TRANSACTIONAL</option>
            <option value="REMINDER">REMINDER</option>
            <option value="ALERT">ALERT</option>
          </Select>
          <Input
            type="number"
            value={leadTimeMinutes}
            onChange={(e) => setLeadTimeMinutes(e.target.value)}
            placeholder="Lead time minutes"
          />
          <Button className="w-full" onClick={() => saveMutation.mutate()}>
            Save Rule
          </Button>
        </div>
      </div>
    </WorkspaceShell>
  );
}

