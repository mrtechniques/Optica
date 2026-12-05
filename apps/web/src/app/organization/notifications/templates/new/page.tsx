'use client';

import { NOTIFICATION_CATEGORIES, NOTIFICATION_CHANNELS } from '@optica/validators';
import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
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

export default function NewNotificationTemplatePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [channel, setChannel] = useState('EMAIL');
  const [category, setCategory] = useState('TRANSACTIONAL');
  const [eventKey, setEventKey] = useState('');
  const [subjectTemplate, setSubjectTemplate] = useState('');
  const [bodyTemplate, setBodyTemplate] = useState(
    'Hello {{customerName}}, your order {{orderNumber}} is ready at {{branchName}}.',
  );
  const [previewOut, setPreviewOut] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: () =>
      notificationsApi.previewTemplate({
        subjectTemplate: subjectTemplate || undefined,
        bodyTemplate,
        variables: {
          customerName: 'Aarav Mehta',
          orderNumber: 'ORD-00012',
          branchName: 'Andheri West',
        },
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setPreviewOut(`${res.subject ? `${res.subject}\n\n` : ''}${res.body}`);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Preview failed.');
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      notificationsApi.createTemplate({
        code,
        name,
        channel,
        category,
        eventKey,
        subjectTemplate: subjectTemplate || undefined,
        bodyTemplate,
      }),
    onSuccess: (created) => {
      router.push(`/organization/notifications/templates/${created.id}`);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Create failed.');
    },
  });

  return (
    <WorkspaceShell
      title="New Notification Template"
      subtitle="Create a safe variable-substituted template"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Templates', href: '/organization/notifications/templates' },
        { label: 'New' },
      ]}
    >
      <NotificationsNav />

      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <Input placeholder="Code (e.g. ORDER_READY_CUSTOM)" value={code} onChange={(e) => setCode(e.target.value)} />
          <Input placeholder="Template Name" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="grid grid-cols-2 gap-2">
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
          </div>
          <Input placeholder="Event Key (e.g. orders.ready_for_collection)" value={eventKey} onChange={(e) => setEventKey(e.target.value)} />
          <Input placeholder="Subject Template (optional)" value={subjectTemplate} onChange={(e) => setSubjectTemplate(e.target.value)} />
          <textarea
            rows={5}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0f2942] focus:outline-none"
            value={bodyTemplate}
            onChange={(e) => setBodyTemplate(e.target.value)}
          />
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => previewMutation.mutate()}>
              Preview
            </Button>
            <Button
              type="button"
              disabled={!code || !name || !eventKey || !bodyTemplate || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              Create Template
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-2">Safe Render Preview</h3>
          <pre className="whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs text-slate-800 min-h-[160px]">
            {previewOut ?? 'Click Preview to test variable substitution and HTML escaping.'}
          </pre>
        </div>
      </div>
    </WorkspaceShell>
  );
}

