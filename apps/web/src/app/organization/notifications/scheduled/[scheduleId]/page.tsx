'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { notificationsApi } from '@/lib/notifications-api';

function ScheduleDetailContent() {
  const params = useParams<{ scheduleId: string }>();
  const scheduleId = params.scheduleId;

  const query = useQuery({
    queryKey: ['notifications', 'schedule', scheduleId],
    queryFn: () => notificationsApi.getSchedule(scheduleId),
    enabled: Boolean(scheduleId),
  });

  const s = query.data;

  return (
    <WorkspaceShell
      title="Scheduled Notification Detail"
      subtitle={s ? `${s.eventKey} · ${s.status}` : 'Loading...'}
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Scheduled', href: '/organization/notifications/scheduled' },
        { label: 'Detail' },
      ]}
    >
      <NotificationsNav />

      {s ? (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2 text-xs">
          <div>Event: <strong>{s.eventKey}</strong></div>
          <div>Channel: <strong>{s.channel}</strong></div>
          <div>Source: <strong>{s.sourceModule} / {s.sourceEntityType} / {s.sourceEntityId}</strong></div>
          <div>Scheduled For: <strong>{String(s.scheduledFor)}</strong> ({s.timezone})</div>
          <div>Status: <strong>{s.status}</strong></div>
          {s.cancelReason ? <div className="text-rose-600">Cancel Reason: {s.cancelReason}</div> : null}
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function ScheduleDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading schedule...</div>}>
      <ScheduleDetailContent />
    </Suspense>
  );
}

