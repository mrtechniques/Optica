'use client';

import { useQuery } from '@tanstack/react-query';
import { NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { notificationsApi } from '@/lib/notifications-api';

export default function DeliveryLogsPage() {
  const logsQuery = useQuery({
    queryKey: ['notifications', 'delivery-logs'],
    queryFn: () => notificationsApi.listDeliveryLogs(),
  });

  return (
    <WorkspaceShell
      title="Delivery Attempt Logs"
      subtitle="Provider dispatch attempts, message IDs & error diagnostics"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Delivery Logs' },
      ]}
    >
      <NotificationsNav />

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Time</th>
              <th className="py-2 pr-3">Channel</th>
              <th className="py-2 pr-3">Adapter</th>
              <th className="py-2 pr-3">Recipient</th>
              <th className="py-2 pr-3">Attempt</th>
              <th className="py-2 pr-3">Result</th>
              <th className="py-2 pr-3">Provider Msg ID</th>
              <th className="py-2">Error</th>
            </tr>
          </thead>
          <tbody>
            {(logsQuery.data ?? []).map((log) => (
              <tr key={log.id} className="border-b border-slate-100">
                <td className="py-2 pr-3">{String(log.attemptedAt).slice(0, 19).replace('T', ' ')}</td>
                <td className="py-2 pr-3">{log.notification.channel}</td>
                <td className="py-2 pr-3 font-mono">{log.providerAdapter}</td>
                <td className="py-2 pr-3">{log.notification.recipientContactSnapshot ?? '-'}</td>
                <td className="py-2 pr-3">#{log.attemptNumber}</td>
                <td className="py-2 pr-3 font-medium">{log.status}</td>
                <td className="py-2 pr-3 font-mono">{log.providerMessageId ?? '-'}</td>
                <td className="py-2 text-rose-600">{log.errorMessage ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}

