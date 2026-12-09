import * as path from 'node:path';

export const GLOBAL_MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MiB

export const ALLOWED_MIME_EXTENSIONS: Record<string, readonly string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
    'docx',
  ],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'text/csv': ['csv'],
  'text/plain': ['txt'],
};

export const BLOCKED_EXTENSIONS = new Set<string>([
  'exe',
  'dll',
  'so',
  'dylib',
  'bat',
  'cmd',
  'ps1',
  'psm1',
  'sh',
  'bash',
  'zsh',
  'js',
  'mjs',
  'cjs',
  'ts',
  'html',
  'htm',
  'xhtml',
  'svg',
  'php',
  'py',
  'rb',
  'pl',
  'jar',
  'msi',
  'vbs',
  'scr',
]);

export interface CategoryUploadPolicy {
  categoryCode: string;
  maxBytes: number;
  allowedMimeTypes: readonly string[];
  allowEmptyFile: boolean;
}

const ALL_ALLOWED_MIMES = Object.keys(ALLOWED_MIME_EXTENSIONS);

export const DEFAULT_CATEGORY_POLICIES: Record<string, CategoryUploadPolicy> = {
  ORGANIZATION_LEGAL: {
    categoryCode: 'ORGANIZATION_LEGAL',
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ],
    allowEmptyFile: false,
  },
  CLINICAL_PRESCRIPTION: {
    categoryCode: 'CLINICAL_PRESCRIPTION',
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ],
    allowEmptyFile: false,
  },
  CLINICAL_REPORT: {
    categoryCode: 'CLINICAL_REPORT',
    maxBytes: 20 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ],
    allowEmptyFile: false,
  },
  SPECTACLE_ORDER_ATTACHMENT: {
    categoryCode: 'SPECTACLE_ORDER_ATTACHMENT',
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/plain',
    ],
    allowEmptyFile: false,
  },
  PROCUREMENT_SUPPLIER: {
    categoryCode: 'PROCUREMENT_SUPPLIER',
    maxBytes: 20 * 1024 * 1024,
    allowedMimeTypes: ALL_ALLOWED_MIMES,
    allowEmptyFile: false,
  },
  SALES_INVOICE: {
    categoryCode: 'SALES_INVOICE',
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    allowEmptyFile: false,
  },
  ACCOUNTING_SUPPORTING: {
    categoryCode: 'ACCOUNTING_SUPPORTING',
    maxBytes: 20 * 1024 * 1024,
    allowedMimeTypes: ALL_ALLOWED_MIMES,
    allowEmptyFile: false,
  },
  CUSTOMER_PORTAL_SHARED: {
    categoryCode: 'CUSTOMER_PORTAL_SHARED',
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
    ],
    allowEmptyFile: false,
  },
  GENERAL_DOCUMENT: {
    categoryCode: 'GENERAL_DOCUMENT',
    maxBytes: GLOBAL_MAX_UPLOAD_BYTES,
    allowedMimeTypes: ALL_ALLOWED_MIMES,
    allowEmptyFile: false,
  },
};

export function normalizeSafeFileName(rawName: string): {
  safeFileName: string;
  extension: string;
} {
  const base = path.basename((rawName ?? '').replace(/\\/g, '/')).trim();
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 200);

  const safeFileName = cleaned || 'document.bin';
  const extMatch = /\.([a-zA-Z0-9]{1,15})$/.exec(safeFileName);
  const extension = extMatch ? extMatch[1].toLowerCase() : '';
  return { safeFileName, extension };
}
