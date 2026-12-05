import { BadRequestException } from '@nestjs/common';
import type {
  NotificationCategory,
  NotificationChannel,
} from '@optica/validators';

const SAFE_PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
const ANY_CURLY_EXPRESSION_REGEX = /\{\{([^}]+)\}\}/g;

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractTemplateVariables(template: string): string[] {
  const matches = Array.from(template.matchAll(ANY_CURLY_EXPRESSION_REGEX));
  const vars = new Set<string>();
  for (const m of matches) {
    const inner = (m[1] ?? '').trim();
    if (!/^[a-zA-Z0-9_]+$/.test(inner)) {
      throw new BadRequestException(
        `Unsafe or invalid template expression "{{${inner}}}". Only alphanumeric/underscore variable names are allowed.`,
      );
    }
    vars.add(inner);
  }
  return Array.from(vars);
}

function stringifyTemplateVar(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (
    typeof val === 'string' ||
    typeof val === 'number' ||
    typeof val === 'boolean'
  ) {
    return String(val);
  }
  return JSON.stringify(val);
}

export function renderSafeTemplate(
  template: string,
  variables: Record<string, unknown> = {},
  options?: { escapeValuesHtml?: boolean; requireAllVariables?: boolean },
): { rendered: string; variablesUsed: string[] } {
  const vars = extractTemplateVariables(template);
  const missing: string[] = [];
  for (const key of vars) {
    if (
      variables[key] === undefined ||
      variables[key] === null ||
      stringifyTemplateVar(variables[key]).trim() === ''
    ) {
      missing.push(key);
    }
  }
  if (options?.requireAllVariables !== false && missing.length > 0) {
    throw new BadRequestException(
      `Missing required template variable(s): ${missing.join(', ')}`,
    );
  }

  const rendered = template.replace(
    SAFE_PLACEHOLDER_REGEX,
    (_full, key: string) => {
      const rawVal = stringifyTemplateVar(variables[key]);
      return options?.escapeValuesHtml ? escapeHtml(rawVal) : rawVal;
    },
  );

  return { rendered, variablesUsed: vars };
}

export interface DefaultTemplateSeed {
  code: string;
  name: string;
  channel: NotificationChannel;
  category: NotificationCategory;
  eventKey: string;
  subjectTemplate: string | null;
  bodyTemplate: string;
}

export const DEFAULT_NOTIFICATION_TEMPLATES: DefaultTemplateSeed[] = [
  {
    code: 'APPOINTMENT_REMINDER_SMS',
    name: 'Appointment Reminder (SMS)',
    channel: 'SMS',
    category: 'REMINDER',
    eventKey: 'clinic.appointment_reminder',
    subjectTemplate: null,
    bodyTemplate:
      'Hello {{customerName}}, reminder for your upcoming visit at {{branchName}} on {{appointmentTime}}. Ref: {{appointmentNumber}}.',
  },
  {
    code: 'APPOINTMENT_REMINDER_WHATSAPP',
    name: 'Appointment Reminder (WhatsApp)',
    channel: 'WHATSAPP',
    category: 'REMINDER',
    eventKey: 'clinic.appointment_reminder',
    subjectTemplate: null,
    bodyTemplate:
      'Hello {{customerName}}, this is a reminder for your appointment {{appointmentNumber}} at {{branchName}} on {{appointmentTime}}.',
  },
  {
    code: 'APPOINTMENT_BOOKED_EMAIL',
    name: 'Appointment Confirmation (Email)',
    channel: 'EMAIL',
    category: 'TRANSACTIONAL',
    eventKey: 'clinic.appointment_booked',
    subjectTemplate: 'Appointment Confirmed: {{appointmentNumber}}',
    bodyTemplate:
      '<p>Hello {{customerName}},</p><p>Your appointment <strong>{{appointmentNumber}}</strong> at {{branchName}} is scheduled for {{appointmentTime}}.</p>',
  },
  {
    code: 'ORDER_READY_WHATSAPP',
    name: 'Spectacle Order Ready (WhatsApp)',
    channel: 'WHATSAPP',
    category: 'TRANSACTIONAL',
    eventKey: 'orders.ready_for_collection',
    subjectTemplate: null,
    bodyTemplate:
      'Hello {{customerName}}, your spectacle order {{orderNumber}} is ready for collection at {{branchName}}.',
  },
  {
    code: 'ORDER_READY_SMS',
    name: 'Spectacle Order Ready (SMS)',
    channel: 'SMS',
    category: 'TRANSACTIONAL',
    eventKey: 'orders.ready_for_collection',
    subjectTemplate: null,
    bodyTemplate:
      'Hello {{customerName}}, your order {{orderNumber}} is ready for collection at {{branchName}}.',
  },
  {
    code: 'PAYMENT_RECEIPT_EMAIL',
    name: 'Payment Receipt (Email)',
    channel: 'EMAIL',
    category: 'TRANSACTIONAL',
    eventKey: 'sales.payment_received',
    subjectTemplate: 'Payment Receipt {{paymentNumber}}',
    bodyTemplate:
      '<p>Hello {{customerName}},</p><p>We received your payment of INR {{amount}} (Ref: {{paymentNumber}}) at {{branchName}}.</p>',
  },
  {
    code: 'INVOICE_ISSUED_EMAIL',
    name: 'Sales Invoice Notification (Email)',
    channel: 'EMAIL',
    category: 'TRANSACTIONAL',
    eventKey: 'sales.invoice_generated',
    subjectTemplate: 'Invoice {{invoiceNumber}} from {{branchName}}',
    bodyTemplate:
      '<p>Hello {{customerName}},</p><p>Your invoice <strong>{{invoiceNumber}}</strong> for INR {{amount}} has been generated.</p>',
  },
  {
    code: 'LOW_STOCK_ALERT_INAPP',
    name: 'Low Stock Alert (In-App)',
    channel: 'IN_APP',
    category: 'ALERT',
    eventKey: 'inventory.low_stock',
    subjectTemplate: 'Low Stock Alert: {{skuName}}',
    bodyTemplate:
      '{{skuName}} at {{branchName}} has dropped to {{availableQty}} units (reorder level: {{reorderLevel}}).',
  },
  {
    code: 'PO_APPROVAL_INAPP',
    name: 'Purchase Order Awaiting Approval (In-App)',
    channel: 'IN_APP',
    category: 'ALERT',
    eventKey: 'procurement.po_awaiting_approval',
    subjectTemplate: 'PO {{poNumber}} Awaiting Approval',
    bodyTemplate:
      'Purchase Order {{poNumber}} for {{supplierName}} (INR {{amount}}) requires your approval.',
  },
  {
    code: 'VOUCHER_APPROVAL_INAPP',
    name: 'Accounting Voucher Awaiting Approval (In-App)',
    channel: 'IN_APP',
    category: 'ALERT',
    eventKey: 'accounting.voucher_awaiting_approval',
    subjectTemplate: 'Voucher {{voucherNumber}} Awaiting Approval',
    bodyTemplate:
      'Accounting voucher {{voucherNumber}} (INR {{amount}}) requires approval before posting.',
  },
];
