'use client';

import {
  REPORT_CATEGORIES,
  REPORT_EXPORT_FORMATS,
  SCHEDULED_REPORT_FREQUENCIES,
} from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  Button,
  Input,
  Select,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { analyticsApi } from '@/lib/analytics-api';

export default function ScheduledReportsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('SALES');
  const [format, setFormat] = useState('CSV');
  const [frequency, setFrequency] = useState('WEEKLY');
  const [deliveryChannel, setDeliveryChannel] = useState('IN_APP');
  const [email, setEmail] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['analytics', 'scheduled-reports'],
    queryFn: () => analyticsApi.listScheduledReports(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      analyticsApi.createScheduledReport({
        name,
        category,
        format,
        frequency,
        deliveryChannel,
        recipientEmails: email ? [email] : [],
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Scheduled report created.');
      setName('');
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'scheduled-reports'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Create failed.');
    },
  });

  const runMutation = useMutation({
    mutationFn: (id: string) => analyticsApi.runScheduledReport(id),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(`Report executed (${res.rowCount} rows) and dispatched via Module 11 Notifications.`);
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'scheduled-reports'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Run failed.');
    },
  });

  const pauseMutation = useMutation({
    mutationFn: ({ id, isPaused }: { id: string; isPaused: boolean }) =>
      analyticsApi.toggleSchedulePause(id, isPaused),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'scheduled-reports'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => analyticsApi.deleteScheduledReport(id),
    onSuccess: async () => {
      setFeedback('Scheduled report deleted.');
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'scheduled-reports'] });
    },
  });

  return (
    <WorkspaceShell
      title="Scheduled Reports"
      subtitle="Automated recurring report delivery via Module 11 Notifications"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Scheduled' }]}
    >
      <AnalyticsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Frequency</th>
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(listQuery.data ?? []).map((s) => (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{s.name}</td>
                  <td className="py-2 pr-3">{s.category}</td>
                  <td className="py-2 pr-3">{s.frequency}</td>
                  <td className="py-2 pr-3">{s.deliveryChannel}</td>
                  <td className="py-2 pr-3">{s.isPaused ? 'Paused' : 'Active'}</td>
                  <td className="py-2 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => runMutation.mutate(s.id)}
                      className="text-[#0f2942] hover:underline font-medium"
                    >
                      Run Now
                    </button>
                    <button
                      type="button"
                      onClick={() => pauseMutation.mutate({ id: s.id, isPaused: !s.isPaused })}
                      className="text-amber-700 hover:underline"
                    >
                      {s.isPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(s.id)}
                      className="text-rose-600 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 h-fit">
          <h3 className="text-sm font-semibold">Create Scheduled Report</h3>
          <Input placeholder="Schedule Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Select value={format} onChange={(e) => setFormat(e.target.value)}>
              {REPORT_EXPORT_FORMATS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </Select>
            <Select value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {SCHEDULED_REPORT_FREQUENCIES.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </Select>
          </div>
          <Select value={deliveryChannel} onChange={(e) => setDeliveryChannel(e.target.value)}>
            <option value="IN_APP">IN_APP</option>
            <option value="EMAIL">EMAIL</option>
          </Select>
          {deliveryChannel === 'EMAIL' ? (
            <Input
              placeholder="Recipient email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          ) : null}
          <Button
            className="w-full"
            disabled={!name || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Create Schedule
          </Button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
