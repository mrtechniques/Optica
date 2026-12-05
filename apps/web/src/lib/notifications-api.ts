import { apiRequest } from './api-client';

export interface NotificationItem {
  id: string;
  recipientType: string;
  recipientContactSnapshot?: string | null;
  recipientNameSnapshot?: string | null;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
  category: string;
  eventKey: string;
  renderedSubject?: string | null;
  renderedBody: string;
  deepLink?: string | null;
  status: string;
  isMockDelivery: boolean;
  retryCount: number;
  failureReason?: string | null;
  readAt?: string | null;
  sentAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
}

export interface NotificationTemplate {
  id: string;
  code: string;
  name: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
  category: string;
  eventKey: string;
  language: string;
  subjectTemplate?: string | null;
  bodyTemplate: string;
  dltTemplateId?: string | null;
  whatsappTemplateName?: string | null;
  approvalStatus: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  isActive: boolean;
  isSystem: boolean;
  version: number;
  versions?: Array<{
    id: string;
    version: number;
    subjectTemplate?: string | null;
    bodyTemplate: string;
    createdAt: string;
  }>;
}

export interface NotificationProviderConfig {
  id: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
  adapterType: string;
  displayName: string;
  isEnabled: boolean;
  isDefault: boolean;
  senderName?: string | null;
  senderAddress?: string | null;
  senderId?: string | null;
  hasCredentials: boolean;
  hasWebhookSecret: boolean;
  lastTestedAt?: string | null;
  lastTestStatus?: string | null;
}

export interface NotificationSchedule {
  id: string;
  eventKey: string;
  sourceModule: string;
  sourceEntityType: string;
  sourceEntityId: string;
  recipientType: string;
  recipientId: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
  category: string;
  scheduledFor: string;
  timezone: string;
  status: 'SCHEDULED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';
  cancelReason?: string | null;
}

function qs(params?: Record<string, string | undefined | null>) {
  const sp = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) sp.set(k, v);
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export const notificationsApi = {
  setup: () =>
    apiRequest<{ createdTemplates: number; createdRules: number }>(
      '/notifications/setup',
      { method: 'POST' },
    ),

  getStats: () =>
    apiRequest<{
      statusCounts: Record<string, number>;
      channelCounts: Record<string, number>;
      pendingSchedules: number;
      recent: NotificationItem[];
    }>('/notifications/stats'),

  getQueueStatus: () =>
    apiRequest<{
      queued: number;
      retryPending: number;
      failed: number;
      scheduled: number;
    }>('/notifications/queue-status'),

  processQueue: () =>
    apiRequest('/notifications/queue/process', { method: 'POST' }),

  getInbox: (unreadOnly = false) =>
    apiRequest<{ unreadCount: number; items: NotificationItem[] }>(
      `/notifications/inbox${unreadOnly ? '?unreadOnly=true' : ''}`,
    ),

  markAsRead: (id: string) =>
    apiRequest<NotificationItem>(`/notifications/inbox/${id}/read`, {
      method: 'POST',
    }),

  markAllAsRead: () =>
    apiRequest<{ updatedCount: number }>('/notifications/inbox/read-all', {
      method: 'POST',
    }),

  send: (payload: {
    recipientType: string;
    recipientContact?: string;
    recipientName?: string;
    channel: string;
    category?: string;
    eventKey: string;
    subject?: string;
    body?: string;
  }) =>
    apiRequest<NotificationItem>('/notifications/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listHistory: (params?: { channel?: string; status?: string; search?: string }) =>
    apiRequest<NotificationItem[]>(`/notifications/history${qs(params)}`),

  retryNotification: (id: string) =>
    apiRequest<NotificationItem>(`/notifications/${id}/retry`, { method: 'POST' }),

  listDeliveryLogs: () =>
    apiRequest<
      Array<{
        id: string;
        attemptNumber: number;
        providerAdapter: string;
        status: string;
        providerMessageId?: string | null;
        errorCode?: string | null;
        errorMessage?: string | null;
        isPermanentError: boolean;
        attemptedAt: string;
        notification: {
          id: string;
          channel: string;
          eventKey: string;
          recipientContactSnapshot?: string | null;
          status: string;
        };
      }>
    >('/notifications/delivery-logs'),

  listTemplates: (params?: { channel?: string }) =>
    apiRequest<NotificationTemplate[]>(`/notifications/templates${qs(params)}`),

  getTemplate: (id: string) =>
    apiRequest<NotificationTemplate>(`/notifications/templates/${id}`),

  createTemplate: (payload: {
    code: string;
    name: string;
    channel: string;
    category: string;
    eventKey: string;
    subjectTemplate?: string;
    bodyTemplate: string;
  }) =>
    apiRequest<NotificationTemplate>('/notifications/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveTemplate: (id: string) =>
    apiRequest<NotificationTemplate>(`/notifications/templates/${id}/approve`, {
      method: 'POST',
    }),

  previewTemplate: (payload: {
    subjectTemplate?: string;
    bodyTemplate: string;
    variables: Record<string, unknown>;
  }) =>
    apiRequest<{ subject: string | null; body: string; variablesUsed: string[] }>(
      '/notifications/templates/preview',
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  listProviders: () =>
    apiRequest<NotificationProviderConfig[]>('/notifications/providers'),

  upsertProvider: (payload: {
    channel: string;
    adapterType: string;
    displayName: string;
    isEnabled?: boolean;
    isDefault?: boolean;
    senderName?: string;
    senderAddress?: string;
    senderId?: string;
    credentials?: Record<string, string>;
  }) =>
    apiRequest<NotificationProviderConfig>('/notifications/providers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  testProvider: (id: string) =>
    apiRequest<NotificationProviderConfig & { connectivityStatus: string }>(
      `/notifications/providers/${id}/test`,
      { method: 'POST' },
    ),

  listPreferences: () =>
    apiRequest<
      Array<{
        id: string;
        channel: string;
        category: string;
        isEnabled: boolean;
      }>
    >('/notifications/preferences'),

  upsertPreference: (payload: {
    channel: string;
    category: string;
    isEnabled: boolean;
  }) =>
    apiRequest('/notifications/preferences', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSuppressions: () =>
    apiRequest<
      Array<{
        id: string;
        channel: string;
        contactValue: string;
        reason: string;
        createdAt: string;
      }>
    >('/notifications/suppressions'),

  addSuppression: (payload: {
    channel: string;
    contactValue: string;
    reason: string;
  }) =>
    apiRequest('/notifications/suppressions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAutomationRules: () =>
    apiRequest<
      Array<{
        id: string;
        eventKey: string;
        name: string;
        category: string;
        channels: string[];
        isEnabled: boolean;
        leadTimeMinutes: number;
      }>
    >('/notifications/automation-rules'),

  upsertAutomationRule: (payload: {
    eventKey: string;
    name: string;
    category: string;
    channels: string[];
    isEnabled: boolean;
    leadTimeMinutes: number;
  }) =>
    apiRequest('/notifications/automation-rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSchedules: (status?: string) =>
    apiRequest<NotificationSchedule[]>(`/notifications/scheduled${qs({ status })}`),

  getSchedule: (id: string) =>
    apiRequest<NotificationSchedule>(`/notifications/scheduled/${id}`),

  cancelSchedule: (id: string, reason?: string) =>
    apiRequest<NotificationSchedule>(`/notifications/scheduled/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};

