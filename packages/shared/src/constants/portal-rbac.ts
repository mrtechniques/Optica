export const PORTAL_PERMISSIONS = {
  DASHBOARD_VIEW: 'portal.dashboard.view',
  PROFILE_VIEW: 'portal.profile.view',
  PROFILE_UPDATE: 'portal.profile.update',
  FAMILY_VIEW: 'portal.family.view',
  FAMILY_MANAGE: 'portal.family.manage',
  PRESCRIPTIONS_VIEW: 'portal.prescriptions.view',
  DOCUMENTS_VIEW: 'portal.documents.view',
  APPOINTMENTS_VIEW: 'portal.appointments.view',
  APPOINTMENTS_REQUEST: 'portal.appointments.request',
  APPOINTMENTS_CANCEL: 'portal.appointments.cancel',
  ORDERS_VIEW: 'portal.orders.view',
  INVOICES_VIEW: 'portal.invoices.view',
  PAYMENTS_VIEW: 'portal.payments.view',
  NOTIFICATIONS_VIEW: 'portal.notifications.view',
  NOTIFICATIONS_MANAGE: 'portal.notifications.manage',
  SUPPORT_CREATE: 'portal.support.create',
  SUPPORT_VIEW: 'portal.support.view',
  LOYALTY_VIEW: 'portal.loyalty.view',
  LOYALTY_REDEEM: 'portal.loyalty.redeem',
} as const;

export type PortalPermission =
  (typeof PORTAL_PERMISSIONS)[keyof typeof PORTAL_PERMISSIONS];

export const DEFAULT_CUSTOMER_PORTAL_PERMISSIONS: readonly PortalPermission[] =
  Object.values(PORTAL_PERMISSIONS);
