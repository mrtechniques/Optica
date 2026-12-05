'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Button, NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { notificationsApi } from '@/lib/notifications-api';

export default function ScheduledNotificationsPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const schedulesQuery = useQuery({
    queryKey: ['notifications', 'scheduled'],
    queryFn: () => notificationsApi.listSchedules(),
  });

  const processMutation = useMutation({
    mutationFn: () => notificationsApi.processQueue(),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Processed due scheduled reminders & retries.');
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Process failed.');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      notificationsApi.cancelSchedule(id, 'Cancelled from dashboard'),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Schedule cancelled.');
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Cancel failed.');
    },
  });

  return (
    <WorkspaceShell
      title="Scheduled Notifications & Reminders"
      subtitle="Timezone-aware appointment, payment & follow-up reminders"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Scheduled' },
      ]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex justify-end mb-3">
          <Button size="sm" variant="outline" onClick={() => processMutation.mutate()}>
            Process Due Queue Now
          </Button>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Event</th>
              <th className="py-2 pr-3">Channel</th>
              <th className="py-2 pr-3">Scheduled For</th>
              <th className="py-2 pr-3">Timezone</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {(schedulesQuery.data ?? []).map((s) => (
              <tr key={s.id} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">
                  <Link
                    href={`/organization/notifications/scheduled/${s.id}`}
                    className="text-[#0f2942] hover:underline"
                  >
                    {s.eventKey}
                  </Link>
                </td>
                <td className="py-2 pr-3">{s.channel}</td>
                <td className="py-2 pr-3">{String(s.scheduledFor).slice(0, 19).replace('T', ' ')}</td>
                <td className="py-2 pr-3">{s.timezone}</td>
                <td className="py-2 pr-3">{s.status}</td>
                <td className="py-2 text-right">
                  {s.status === 'SCHEDULED' ? (
                    <button
                      type="button"
                      onClick={() => cancelMutation.mutate(s.id)}
                      className="text-rose-600 hover:underline"
                    >
                      Cancel
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}

