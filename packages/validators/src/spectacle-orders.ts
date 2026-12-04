export const SPECTACLE_ORDER_TYPES = [
  'FULL_SPECTACLE',
  'FRAME_ONLY',
  'LENS_ONLY',
  'REPLACEMENT_LENS',
  'REPAIR',
  'SUNGLASSES',
  'CONTACT_LENS',
  'OTHER',
] as const;
export type SpectacleOrderType = (typeof SPECTACLE_ORDER_TYPES)[number];

export const SPECTACLE_ORDER_SOURCES = [
  'IN_HOUSE_PRESCRIPTION',
  'EXTERNAL_PRESCRIPTION',
  'NO_PRESCRIPTION',
  'EXISTING_CUSTOMER_ORDER',
] as const;
export type SpectacleOrderSource = (typeof SPECTACLE_ORDER_SOURCES)[number];

export const SPECTACLE_ORDER_STATUSES = [
  'DRAFT',
  'CONFIRMED',
  'FRAME_PENDING',
  'FRAME_RESERVED',
  'MEASUREMENTS_PENDING',
  'READY_FOR_LAB',
  'SENT_TO_LAB',
  'LAB_PROCESSING',
  'LAB_COMPLETED',
  'RECEIVED_FROM_LAB',
  'QUALITY_CHECK',
  'ASSEMBLY',
  'READY_FOR_COLLECTION',
  'PARTIALLY_DELIVERED',
  'DELIVERED',
  'ON_HOLD',
  'CANCELLED',
  'REMAKE_REQUESTED',
  'REMAKE_IN_PROGRESS',
  'CLOSED',
] as const;
export type SpectacleOrderStatus = (typeof SPECTACLE_ORDER_STATUSES)[number];

export const SPECTACLE_ORDER_ITEM_TYPES = [
  'FRAME',
  'RIGHT_LENS',
  'LEFT_LENS',
  'LENS_PAIR',
  'ACCESSORY',
  'SERVICE',
  'OTHER',
] as const;
export type SpectacleOrderItemType =
  (typeof SPECTACLE_ORDER_ITEM_TYPES)[number];

export const LENS_CATEGORIES = [
  'SINGLE_VISION',
  'BIFOCAL',
  'PROGRESSIVE',
  'OCCUPATIONAL',
  'READING',
  'COMPUTER',
  'PLANO',
  'OTHER',
] as const;
export type LensCategory = (typeof LENS_CATEGORIES)[number];

export const LABORATORY_STATUSES = ['ACTIVE', 'INACTIVE', 'BLOCKED'] as const;
export type LaboratoryStatus = (typeof LABORATORY_STATUSES)[number];

export const LABORATORY_ORDER_STATUSES = [
  'DRAFT',
  'READY_TO_DISPATCH',
  'DISPATCHED',
  'ACKNOWLEDGED',
  'PROCESSING',
  'ON_HOLD',
  'COMPLETED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'REJECTED',
  'CANCELLED',
] as const;
export type LaboratoryOrderStatus = (typeof LABORATORY_ORDER_STATUSES)[number];

export const QUALITY_INSPECTION_OVERALL_STATUSES = [
  'PASSED',
  'FAILED',
  'CONDITIONAL_PASS',
  'REQUIRES_REWORK',
] as const;
export type QualityInspectionOverallStatus =
  (typeof QUALITY_INSPECTION_OVERALL_STATUSES)[number];

export const QUALITY_CHECK_ITEM_STATUSES = [
  'PASS',
  'FAIL',
  'NOT_APPLICABLE',
  'NOT_CHECKED',
] as const;
export type QualityCheckItemStatus =
  (typeof QUALITY_CHECK_ITEM_STATUSES)[number];

export const ASSEMBLY_FITTING_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'REQUIRES_REWORK',
] as const;
export type AssemblyFittingStatus = (typeof ASSEMBLY_FITTING_STATUSES)[number];

export const DELIVERY_METHODS = [
  'STORE_COLLECTION',
  'HOME_DELIVERY',
  'COURIER',
  'OTHER',
] as const;
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number];

export const REMAKE_REASONS = [
  'WRONG_POWER',
  'WRONG_AXIS',
  'WRONG_PD',
  'WRONG_FITTING_HEIGHT',
  'COATING_DEFECT',
  'LENS_DAMAGE',
  'FRAME_DAMAGE',
  'CUSTOMER_DISCOMFORT',
  'PRESCRIPTION_CHANGE',
  'OTHER',
] as const;
export type RemakeReason = (typeof REMAKE_REASONS)[number];

export const REMAKE_RESPONSIBILITIES = [
  'LABORATORY',
  'OPTICA',
  'SUPPLIER',
  'CUSTOMER',
  'UNDETERMINED',
] as const;
export type RemakeResponsibility = (typeof REMAKE_RESPONSIBILITIES)[number];

export function isValidPdValue(value: number): boolean {
  return value >= 20 && value <= 85;
}

export function isValidFittingHeight(value: number): boolean {
  return value >= 8 && value <= 45;
}
