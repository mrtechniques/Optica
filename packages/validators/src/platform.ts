export const SUPPORT_ACCESS_MODES = [
  'READ_ONLY',
  'LIMITED_SUPPORT',
] as const;
export type SupportAccessMode = (typeof SUPPORT_ACCESS_MODES)[number];

export const SUPPORT_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'TERMINATED',
] as const;
export type SupportRequestStatus = (typeof SUPPORT_REQUEST_STATUSES)[number];
