'use client';

import { ProviderConfigPanel } from '@/components/notifications/provider-config-panel';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

export default function SmsProviderPage() {
  return (
    <WorkspaceShell
      title="SMS Provider Configuration"
      subtitle="Configure Indian DLT-compliant SMS gateways"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Providers', href: '/organization/notifications/providers' },
        { label: 'SMS' },
      ]}
    >
      <ProviderConfigPanel channel="SMS" adapters={['MOCK_SMS', 'MSG91', 'TWILIO']} />
    </WorkspaceShell>
  );
}

