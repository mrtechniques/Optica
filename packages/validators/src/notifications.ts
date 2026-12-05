export const NOTIFICATION_CHANNELS = [
  'IN_APP',
  'EMAIL',
  'SMS',
  'WHATSAPP',
] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_CATEGORIES = [
  'TRANSACTIONAL',
  'REMINDER',
  'ALERT',
  'MARKETING',
  'SYSTEM',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_STATUSES = [
  'DRAFT',
  'QUEUED',
  'PROCESSING',
  'SENT',
  'DELIVERED',
  'READ',
  'FAILED',
  'RETRY_PENDING',
  'CANCELLED',
  'SUPPRESSED',
] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_RECIPIENT_TYPES = [
  'USER',
  'CUSTOMER',
  'PATIENT',
  'SUPPLIER',
  'LABORATORY',
  'EXTERNAL',
] as const;
export type NotificationRecipientType =
  (typeof NOTIFICATION_RECIPIENT_TYPES)[number];

export const TEMPLATE_APPROVAL_STATUSES = [
  'DRAFT',
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;
export type TemplateApprovalStatus =
  (typeof TEMPLATE_APPROVAL_STATUSES)[number];

export const PROVIDER_ADAPTER_TYPES = [
  'MOCK_EMAIL',
  'MOCK_SMS',
  'MOCK_WHATSAPP',
  'IN_APP',
  'RESEND',
  'SENDGRID',
  'MSG91',
  'TWILIO',
  'WHATSAPP_CLOUD',
] as const;
export type ProviderAdapterType = (typeof PROVIDER_ADAPTER_TYPES)[number];

export const NOTIFICATION_SCHEDULE_STATUSES = [
  'SCHEDULED',
  'PROCESSING',
  'COMPLETED',
  'CANCELLED',
  'FAILED',
] as const;
export type NotificationScheduleStatus =
  (typeof NOTIFICATION_SCHEDULE_STATUSES)[number];
