export const ANALYTICS_DATE_PRESETS = [
  'TODAY',
  'YESTERDAY',
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'PREVIOUS_MONTH',
  'THIS_QUARTER',
  'THIS_FY',
  'PREVIOUS_FY',
  'CUSTOM',
] as const;
export type AnalyticsDatePreset = (typeof ANALYTICS_DATE_PRESETS)[number];

export const REPORT_CATEGORIES = [
  'SALES',
  'INVENTORY',
  'PROCUREMENT',
  'CLINIC',
  'SPECTACLE_ORDERS',
  'CUSTOMERS',
  'FINANCE',
  'BRANCHES',
  'STAFF',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_EXPORT_FORMATS = ['CSV', 'XLSX', 'PDF'] as const;
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

export const SCHEDULED_REPORT_FREQUENCIES = [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
] as const;
export type ScheduledReportFrequency =
  (typeof SCHEDULED_REPORT_FREQUENCIES)[number];
