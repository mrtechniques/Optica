'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button, NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { notificationsApi } from '@/lib/notifications-api';

function TemplateDetailContent() {
  const params = useParams<{ templateId: string }>();
  const templateId = params.templateId;
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['notifications', 'template', templateId],
    queryFn: () => notificationsApi.getTemplate(templateId),
    enabled: Boolean(templateId),
  });

  const approveMutation = useMutation({
    mutationFn: () => notificationsApi.approveTemplate(templateId),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Template approved for dispatch.');
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Approval failed.');
    },
  });

  const t = query.data;

  return (
    <WorkspaceShell
      title={t ? t.name : 'Template Details'}
      subtitle={t ? `${t.code} · ${t.channel} · v${t.version}` : 'Loading...'}
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Templates', href: '/organization/notifications/templates' },
        { label: t?.code ?? 'Detail' },
      ]}
    >
      <NotificationsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {t ? (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-600">
              Event: <strong>{t.eventKey}</strong> · Status: <strong>{t.approvalStatus}</strong>
            </div>
            {t.approvalStatus !== 'APPROVED' ? (
              <Button size="sm" onClick={() => approveMutation.mutate()}>
                Approve Template
              </Button>
            ) : null}
          </div>

          {t.subjectTemplate ? (
            <div className="text-xs">
              <div className="text-slate-500">Subject</div>
              <div className="font-medium mt-0.5">{t.subjectTemplate}</div>
            </div>
          ) : null}

          <div className="text-xs">
            <div className="text-slate-500">Body</div>
            <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-3 text-slate-800">
              {t.bodyTemplate}
            </pre>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function NotificationTemplateDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading template...</div>}>
      <TemplateDetailContent />
    </Suspense>
  );
}

