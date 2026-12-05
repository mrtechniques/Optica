'use client';

import { ProviderConfigPanel } from '@/components/notifications/provider-config-panel';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

export default function WhatsappProviderPage() {
  return (
    <WorkspaceShell
      title="WhatsApp Business Configuration"
      subtitle="Configure official WhatsApp Cloud API adapter"
      breadcrumbs={[
        { label: 'Notifications', href: '/organization/notifications' },
        { label: 'Providers', href: '/organization/notifications/providers' },
        { label: 'WhatsApp' },
      ]}
    >
      <ProviderConfigPanel channel="WHATSAPP" adapters={['MOCK_WHATSAPP', 'WHATSAPP_CLOUD']} />
    </WorkspaceShell>
  );
}

