'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Button, NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { notificationsApi } from '@/lib/notifications-api';

export default function NotificationTemplatesPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const templatesQuery = useQuery({
    queryKey: ['notifications', 'templates'],
    queryFn: () => notificationsApi.listTemplates(),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.approveTemplate(id),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Template approved.');
      await queryClient.invalidateQueries({ queryKey: ['notifications', 'templates'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Approval failed.');
    },
  });

  return (
    <WorkspaceShell
      title="Notification Templates"
      subtitle="Versioned, approval-controlled message templates"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Templates' },
      ]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex justify-end mb-3">
          <Link href="/organization/notifications/templates/new">
            <Button size="sm">+ New Template</Button>
          </Link>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Code</th>
              <th className="py-2 pr-3">Name</th>
              <th className="py-2 pr-3">Channel</th>
              <th className="py-2 pr-3">Event</th>
              <th className="py-2 pr-3">Version</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {(templatesQuery.data ?? []).map((t) => (
              <tr key={t.id} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-mono">
                  <Link
                    href={`/organization/notifications/templates/${t.id}`}
                    className="text-[#0f2942] hover:underline"
                  >
                    {t.code}
                  </Link>
                </td>
                <td className="py-2 pr-3 font-medium">{t.name}</td>
                <td className="py-2 pr-3">{t.channel}</td>
                <td className="py-2 pr-3">{t.eventKey}</td>
                <td className="py-2 pr-3">v{t.version}</td>
                <td className="py-2 pr-3">{t.approvalStatus}</td>
                <td className="py-2 text-right">
                  {t.approvalStatus !== 'APPROVED' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => approveMutation.mutate(t.id)}
                    >
                      Approve
                    </Button>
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

