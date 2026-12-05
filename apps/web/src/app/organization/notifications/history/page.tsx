'use client';

import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES } from '@optica/validators';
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

export default function NotificationsHistoryPage() {
  const queryClient = useQueryClient();
  const [channel, setChannel] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const historyQuery = useQuery({
    queryKey: ['notifications', 'history', channel, status, search],
    queryFn: () =>
      notificationsApi.listHistory({
        channel: channel || undefined,
        status: status || undefined,
        search: search || undefined,
      }),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.retryNotification(id),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(`Retry executed: status is now ${res.status}.`);
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Retry failed.');
    },
  });

  return (
    <WorkspaceShell
      title="Notification History"
      subtitle="Search multi-channel notification history and retry failed deliveries"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'History' },
      ]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap gap-3">
          <Input
            placeholder="Search contact, name, or event..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-60"
          />
          <Select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-40">
            <option value="">All Channels</option>
            {NOTIFICATION_CHANNELS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
            <option value="">All Statuses</option>
            {NOTIFICATION_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Event</th>
                <th className="py-2 pr-3">Recipient</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Retries</th>
                <th className="py-2 pr-3">Failure</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {(historyQuery.data ?? []).map((n) => (
                <tr key={n.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{n.channel}</td>
                  <td className="py-2 pr-3">{n.eventKey}</td>
                  <td className="py-2 pr-3">{n.recipientContactSnapshot ?? '-'}</td>
                  <td className="py-2 pr-3">{n.status}</td>
                  <td className="py-2 pr-3">{n.retryCount}</td>
                  <td className="py-2 pr-3 max-w-xs truncate text-rose-600">{n.failureReason ?? '-'}</td>
                  <td className="py-2 text-right">
                    {n.status === 'FAILED' || n.status === 'RETRY_PENDING' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => retryMutation.mutate(n.id)}
                      >
                        Retry
                      </Button>
                    ) : null}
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

