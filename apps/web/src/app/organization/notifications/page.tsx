'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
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

export default function NotificationsDashboardPage() {
  const queryClient = useQueryClient();
  const [channel, setChannel] = useState('EMAIL');
  const [contact, setContact] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const statsQuery = useQuery({
    queryKey: ['notifications', 'stats'],
    queryFn: () => notificationsApi.getStats(),
  });

  const queueQuery = useQuery({
    queryKey: ['notifications', 'queue-status'],
    queryFn: () => notificationsApi.getQueueStatus(),
  });

  const setupMutation = useMutation({
    mutationFn: () => notificationsApi.setup(),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(
        `Seeded ${res.createdTemplates} default template(s) and ${res.createdRules} automation rule(s).`,
      );
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Setup failed.');
    },
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      notificationsApi.send({
        recipientType: 'EXTERNAL',
        recipientContact: contact,
        channel,
        category: 'TRANSACTIONAL',
        eventKey: 'manual.test',
        subject: subject || undefined,
        body,
      }),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(`Notification ${res.status} (${res.channel}).`);
      setContact('');
      setSubject('');
      setBody('');
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Send failed.');
    },
  });

  const stats = statsQuery.data;
  const q = queueQuery.data;

  return (
    <WorkspaceShell
      title="Notifications & Communication"
      subtitle="Multi-channel delivery engine, templates, reminders & consent tracking"
      breadcrumbs={[{ label: 'Notifications' }]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="text-xs text-slate-600">
          Seed default OPTICA templates (Appointments, Orders, Sales, Inventory, Procurement, Accounting) &amp; automation rules.
        </div>
        <Button
          size="sm"
          onClick={() => setupMutation.mutate()}
          disabled={setupMutation.isPending}
        >
          {setupMutation.isPending ? 'Initializing...' : 'Initialize Default Templates'}
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Sent / Delivered</div>
          <div className="text-xl font-semibold mt-1">
            {(stats?.statusCounts.SENT ?? 0) +
              (stats?.statusCounts.DELIVERED ?? 0) +
              (stats?.statusCounts.READ ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Failed / Retry Pending</div>
          <div className="text-xl font-semibold text-rose-600 mt-1">
            {(q?.failed ?? 0) + (q?.retryPending ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Failed: {q?.failed ?? 0} · Retrying: {q?.retryPending ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Scheduled Reminders</div>
          <div className="text-xl font-semibold mt-1">{q?.scheduled ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Channels Active</div>
          <div className="text-xs text-slate-700 mt-2 space-y-0.5">
            <div>Email: {stats?.channelCounts.EMAIL ?? 0}</div>
            <div>SMS: {stats?.channelCounts.SMS ?? 0} · WhatsApp: {stats?.channelCounts.WHATSAPP ?? 0}</div>
            <div>In-App: {stats?.channelCounts.IN_APP ?? 0}</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">Recent Notifications</h3>
            <Link
              href="/organization/notifications/history"
              className="text-xs font-medium text-[#0f2942] hover:underline"
            >
              View All History
            </Link>
          </div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Event</th>
                <th className="py-2 pr-3">Recipient</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Date</th>
              </tr>
            </thead>
            <tbody>
              {(stats?.recent ?? []).map((n) => (
                <tr key={n.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{n.channel}</td>
                  <td className="py-2 pr-3">{n.eventKey}</td>
                  <td className="py-2 pr-3">{n.recipientContactSnapshot ?? n.recipientNameSnapshot ?? '-'}</td>
                  <td className="py-2 pr-3">
                    {n.status}
                    {n.isMockDelivery ? ' (Mock)' : ''}
                  </td>
                  <td className="py-2 text-right">{String(n.createdAt).slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 h-fit">
          <h3 className="text-sm font-semibold">Quick Dispatch</h3>
          <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="EMAIL">EMAIL</option>
            <option value="SMS">SMS</option>
            <option value="WHATSAPP">WHATSAPP</option>
          </Select>
          <Input
            placeholder="Recipient email or phone"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
          {channel === 'EMAIL' ? (
            <Input
              placeholder="Subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          ) : null}
          <Input
            placeholder="Message body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <Button
            className="w-full"
            disabled={!contact || !body || sendMutation.isPending}
            onClick={() => sendMutation.mutate()}
          >
            {sendMutation.isPending ? 'Sending...' : 'Send Notification'}
          </Button>
        </div>
      </div>
    </WorkspaceShell>
  );
}

