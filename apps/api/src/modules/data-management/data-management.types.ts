export const MAX_IMPORT_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_IMPORT_ROWS = 5000;
export const IMPORT_BATCH_SIZE = 100;
export const MAX_EXPORT_ROWS = 10000;
export const EXPORT_EXPIRY_HOURS = 24;

export interface TemplateFieldDefinition {
  key: string;
  label: string;
  required: boolean;
  type:
    'string' | 'number' | 'integer' | 'boolean' | 'date' | 'email' | 'phone';
  description: string;
  allowedValues?: string[];
  aliases: string[];
  example: string | number | boolean;
}

export interface ImportTemplateDefinition {
  entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING';
  title: string;
  description: string;
  instructions: string[];
  fields: TemplateFieldDefinition[];
}

export function cellToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

/**
 * Mitigates spreadsheet formula injection (CWE-1236) in CSV and XLSX cells.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = cellToString(value);
  let i = 0;
  while (i < str.length && str.charCodeAt(i) <= 0x1f) {
    i++;
  }
  const trimmedStart = str.slice(i);
  if (/^[=+\-@\t\r]/.test(trimmedStart)) {
    return `'${str}`;
  }
  return str;
}

export const IMPORT_TEMPLATES: Record<
  'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING',
  ImportTemplateDefinition
> = {
  CUSTOMERS: {
    entityType: 'CUSTOMERS',
    title: 'Customer Import Template',
    description:
      'Import retail & clinic customers into Module 04 without overwriting financial or identity fields silently.',
    instructions: [
      'Provide at least name and phone (or email).',
      'customer_code is optional; if omitted, OPTICA generates a customer number.',
      'Duplicate detection checks customer_code, phone, and email within the organization.',
      'Default duplicate policy is SKIP.',
    ],
    fields: [
      {
        key: 'customer_code',
        label: 'Customer Code',
        required: false,
        type: 'string',
        description: 'Existing customer code or legacy customer ID',
        aliases: ['customer code', 'code', 'cust_code', 'customer_number'],
        example: 'CUST-1001',
      },
      {
        key: 'name',
        label: 'Full Name',
        required: true,
        type: 'string',
        description: 'Customer full name or display name',
        aliases: ['customer name', 'full name', 'display name', 'display_name'],
        example: 'Aarav Sharma',
      },
      {
        key: 'phone',
        label: 'Mobile / Phone',
        required: true,
        type: 'phone',
        description: '10-15 digit phone number',
        aliases: ['mobile', 'mobile_number', 'phone_number', 'contact', 'tel'],
        example: '9876543210',
      },
      {
        key: 'email',
        label: 'Email Address',
        required: false,
        type: 'email',
        description: 'Valid email address',
        aliases: ['email address', 'e-mail', 'mail'],
        example: 'aarav.sharma@example.in',
      },
      {
        key: 'address',
        label: 'Address',
        required: false,
        type: 'string',
        description: 'Street / locality address line',
        aliases: ['address_line1', 'street', 'full_address'],
        example: '14 MG Road, Bengaluru',
      },
      {
        key: 'date_of_birth',
        label: 'Date of Birth',
        required: false,
        type: 'date',
        description: 'ISO date YYYY-MM-DD',
        aliases: ['dob', 'birth_date', 'birthdate'],
        example: '1990-05-14',
      },
      {
        key: 'customer_type',
        label: 'Customer Type',
        required: false,
        type: 'string',
        description: 'INDIVIDUAL or BUSINESS',
        allowedValues: ['INDIVIDUAL', 'BUSINESS', 'CORPORATE'],
        aliases: ['type', 'account_type'],
        example: 'INDIVIDUAL',
      },
      {
        key: 'notes',
        label: 'Notes',
        required: false,
        type: 'string',
        description: 'Optional CRM notes',
        aliases: ['remarks', 'comment', 'comments'],
        example: 'Migrated from legacy POS',
      },
    ],
  },

  PRODUCTS: {
    entityType: 'PRODUCTS',
    title: 'Optical Product Catalogue Import Template',
    description:
      'Import frames, lenses, contact lenses, and accessories into Module 05.',
    instructions: [
      'sku, product_name, category, selling_price, and product_type are required.',
      'product_type must be FRAME, LENS, CONTACT_LENS, ACCESSORY, SERVICE, or OTHER.',
      'Optical attributes (frame_colour, frame_material, lens_index, etc.) are stored in structured product attributes.',
    ],
    fields: [
      {
        key: 'sku',
        label: 'SKU',
        required: true,
        type: 'string',
        description: 'Unique product SKU',
        aliases: ['product_sku', 'item_code', 'code'],
        example: 'FRM-RB-2140-BLK',
      },
      {
        key: 'barcode',
        label: 'Barcode',
        required: false,
        type: 'string',
        description: 'EAN/UPC or internal barcode',
        aliases: ['ean', 'upc', 'ean13'],
        example: '8901234567890',
      },
      {
        key: 'product_name',
        label: 'Product Name',
        required: true,
        type: 'string',
        description: 'Display name of product',
        aliases: ['name', 'item_name', 'title'],
        example: 'Wayfarer Classic Frame',
      },
      {
        key: 'category',
        label: 'Category',
        required: true,
        type: 'string',
        description: 'Existing category name or code',
        aliases: ['category_name', 'category_code'],
        example: 'Frames',
      },
      {
        key: 'brand',
        label: 'Brand',
        required: false,
        type: 'string',
        description: 'Brand name',
        aliases: ['brand_name', 'manufacturer'],
        example: 'RayStyle',
      },
      {
        key: 'model',
        label: 'Model',
        required: false,
        type: 'string',
        description: 'Model number or name',
        aliases: ['model_no', 'model_number'],
        example: 'RS-2140',
      },
      {
        key: 'product_type',
        label: 'Product Type',
        required: true,
        type: 'string',
        description: 'Optical product classification',
        allowedValues: [
          'FRAME',
          'LENS',
          'CONTACT_LENS',
          'ACCESSORY',
          'SUNGLASSES',
          'SOLUTION',
          'OTHER',
        ],
        aliases: ['type', 'item_type'],
        example: 'FRAME',
      },
      {
        key: 'cost_price',
        label: 'Cost Price',
        required: false,
        type: 'number',
        description: 'Purchase/cost price (>= 0)',
        aliases: ['purchase_price', 'cost', 'cp'],
        example: 1800,
      },
      {
        key: 'selling_price',
        label: 'Selling Price',
        required: true,
        type: 'number',
        description: 'Retail selling price (> 0)',
        aliases: ['mrp', 'price', 'sp', 'retail_price'],
        example: 3490,
      },
      {
        key: 'tax_rate',
        label: 'Tax Rate (%)',
        required: false,
        type: 'number',
        description: 'Organization-configured GST/tax rate percentage',
        aliases: ['gst', 'gst_rate', 'tax_percent'],
        example: 12,
      },
      {
        key: 'description',
        label: 'Description',
        required: false,
        type: 'string',
        description: 'Product description',
        aliases: ['desc', 'details'],
        example: 'Acetate full-rim frame',
      },
      {
        key: 'frame_colour',
        label: 'Frame Colour',
        required: false,
        type: 'string',
        description: 'Optical frame colour',
        aliases: ['colour', 'color', 'frame_color'],
        example: 'Matte Black',
      },
      {
        key: 'frame_material',
        label: 'Frame Material',
        required: false,
        type: 'string',
        description: 'Acetate, Titanium, Metal, TR90, etc.',
        aliases: ['material'],
        example: 'Acetate',
      },
      {
        key: 'lens_index',
        label: 'Lens Index',
        required: false,
        type: 'string',
        description: '1.50, 1.56, 1.60, 1.67, 1.74',
        aliases: ['index'],
        example: '1.60',
      },
    ],
  },

  INVENTORY_OPENING: {
    entityType: 'INVENTORY_OPENING',
    title: 'Inventory Opening Stock Template',
    description:
      'Record controlled opening stock balances by SKU and branch through Module 05 InventoryService.',
    instructions: [
      'sku, branch_code, and opening_quantity (> 0) are required.',
      'Opening stock creates an OPENING_STOCK movement; it never silently overwrites existing stock without validation.',
    ],
    fields: [
      {
        key: 'sku',
        label: 'Product SKU',
        required: true,
        type: 'string',
        description: 'Existing product/variant SKU',
        aliases: ['product_sku', 'item_code'],
        example: 'FRM-RB-2140-BLK',
      },
      {
        key: 'branch_code',
        label: 'Branch Code',
        required: true,
        type: 'string',
        description: 'Target authorized branch code',
        aliases: ['branch', 'store_code'],
        example: 'HQ',
      },
      {
        key: 'opening_quantity',
        label: 'Opening Quantity',
        required: true,
        type: 'integer',
        description: 'Positive integer opening quantity',
        aliases: ['quantity', 'qty', 'stock', 'opening_qty'],
        example: 15,
      },
      {
        key: 'unit_cost',
        label: 'Unit Cost',
        required: false,
        type: 'number',
        description: 'Unit cost price',
        aliases: ['cost', 'cost_price'],
        example: 1800,
      },
      {
        key: 'batch_reference',
        label: 'Batch Reference',
        required: false,
        type: 'string',
        description: 'Optional batch/lot reference',
        aliases: ['batch', 'lot', 'batch_no'],
        example: 'OPEN-2026-01',
      },
      {
        key: 'opening_date',
        label: 'Opening Date',
        required: false,
        type: 'date',
        description: 'ISO date YYYY-MM-DD',
        aliases: ['date', 'as_of_date'],
        example: '2026-04-01',
      },
    ],
  },
};
