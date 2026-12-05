'use client';

import { ProviderConfigPanel } from '@/components/notifications/provider-config-panel';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

export default function EmailProviderPage() {
  return (
    <WorkspaceShell
      title="Email Provider Configuration"
      subtitle="Configure transactional email delivery"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Providers', href: '/organization/notifications/providers' },
        { label: 'Email' },
      ]}
    >
      <ProviderConfigPanel channel="EMAIL" adapters={['MOCK_EMAIL', 'RESEND', 'SENDGRID']} />
    </WorkspaceShell>
  );
}

