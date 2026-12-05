'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { NotificationsNav } from '@/components/notifications/notifications-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { notificationsApi } from '@/lib/notifications-api';

export default function NotificationProvidersHubPage() {
  const query = useQuery({
    queryKey: ['notifications', 'providers'],
    queryFn: () => notificationsApi.listProviders(),
  });

  return (
    <WorkspaceShell
      title="Notification Providers"
      subtitle="Configure Email, SMS & WhatsApp Business adapters"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Providers' },
      ]}
    >
      <NotificationsNav />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Link
          href="/organization/notifications/providers/email"
          className="rounded-lg border border-slate-200 bg-white p-5 hover:border-[#0f2942]"
        >
          <h3 className="text-sm font-semibold">Email Providers</h3>
          <p className="text-xs text-slate-500 mt-1">Resend, SendGrid, or Development Mock Email.</p>
        </Link>
        <Link
          href="/organization/notifications/providers/sms"
          className="rounded-lg border border-slate-200 bg-white p-5 hover:border-[#0f2942]"
        >
          <h3 className="text-sm font-semibold">SMS Providers (DLT)</h3>
          <p className="text-xs text-slate-500 mt-1">MSG91, Twilio, or Development Mock SMS.</p>
        </Link>
        <Link
          href="/organization/notifications/providers/whatsapp"
          className="rounded-lg border border-slate-200 bg-white p-5 hover:border-[#0f2942]"
        >
          <h3 className="text-sm font-semibold">WhatsApp Business</h3>
          <p className="text-xs text-slate-500 mt-1">Official Cloud API or Development Mock WhatsApp.</p>
        </Link>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">All Configured Providers</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Channel</th>
              <th className="py-2 pr-3">Display Name</th>
              <th className="py-2 pr-3">Adapter</th>
              <th className="py-2 pr-3">Enabled</th>
              <th className="py-2 text-right">Last Test</th>
            </tr>
          </thead>
          <tbody>
            {(query.data ?? []).map((p) => (
              <tr key={p.id} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{p.channel}</td>
                <td className="py-2 pr-3">{p.displayName}</td>
                <td className="py-2 pr-3 font-mono">{p.adapterType}</td>
                <td className="py-2 pr-3">{p.isEnabled ? 'Yes' : 'No'}</td>
                <td className="py-2 text-right">{p.lastTestStatus ?? 'Not tested'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}

