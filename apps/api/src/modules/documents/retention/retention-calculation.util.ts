import type {
  DocumentRetentionAnchorType,
  DocumentRetentionDomain,
  DocumentRetentionStatus,
} from '@prisma/client';

export const DOMAIN_ANCHOR_COMPATIBILITY: Record<
  DocumentRetentionDomain,
  readonly DocumentRetentionAnchorType[]
> = {
  CLINICAL: [
    'UPLOAD_DATE',
    'CLINICAL_ENCOUNTER_CLOSED_DATE',
    'OTHER_APPROVED_DATE',
  ],
  TAX_INVOICE: [
    'UPLOAD_DATE',
    'INVOICE_ISSUE_DATE',
    'FINANCIAL_PERIOD_END',
    'OTHER_APPROVED_DATE',
  ],
  ACCOUNTING: [
    'UPLOAD_DATE',
    'FINANCIAL_PERIOD_END',
    'TRANSACTION_COMPLETION_DATE',
    'OTHER_APPROVED_DATE',
  ],
  PROCUREMENT: [
    'UPLOAD_DATE',
    'TRANSACTION_COMPLETION_DATE',
    'FINANCIAL_PERIOD_END',
    'OTHER_APPROVED_DATE',
  ],
  CUSTOMER: [
    'UPLOAD_DATE',
    'TRANSACTION_COMPLETION_DATE',
    'OTHER_APPROVED_DATE',
  ],
  GENERAL: ['UPLOAD_DATE', 'OTHER_APPROVED_DATE'],
};

export function isDomainAnchorCompatible(
  domain: DocumentRetentionDomain,
  anchorType: DocumentRetentionAnchorType,
): boolean {
  return DOMAIN_ANCHOR_COMPATIBILITY[domain].includes(anchorType);
}

export interface RetentionPolicyCandidate {
  id: string;
  policyCode: string;
  version: number;
  scope: 'PLATFORM_FLOOR' | 'ORGANIZATION';
  domain: DocumentRetentionDomain;
  categoryCode: string | null;
  anchorType: DocumentRetentionAnchorType;
  retentionDays: number;
  minimumRetentionDays: number | null;
}

export interface RetentionAnchorContext {
  uploadDate: Date | null;
  invoiceIssueDate?: Date | null;
  transactionCompletionDate?: Date | null;
  clinicalEncounterClosedDate?: Date | null;
  financialPeriodEnd?: Date | null;
  otherApprovedDate?: Date | null;
}

export interface RetentionCalculationInput {
  categoryCode: string;
  hasClinicalLink: boolean;
  hasInvoiceLink: boolean;
  hasProcurementLink: boolean;
  hasCustomerLink: boolean;
  platformFloors: readonly RetentionPolicyCandidate[];
  organizationPolicies: readonly RetentionPolicyCandidate[];
  categoryDefaultDays: number | null;
  anchors: RetentionAnchorContext;
  existingLockedMinimumUntil?: Date | null;
}

export interface RetentionProvenanceEntry {
  domain: DocumentRetentionDomain;
  source: 'PLATFORM_FLOOR' | 'ORG_POLICY' | 'CATEGORY_DEFAULT';
  policyId: string | null;
  policyCode: string | null;
  policyVersion: number | null;
  anchorType: DocumentRetentionAnchorType;
  anchorDate: string | null;
  retentionDays: number;
  calculatedUntil: string | null;
  missingAnchor: boolean;
}

export interface RetentionProvenance {
  applicableDomains: DocumentRetentionDomain[];
  evaluatedObligations: RetentionProvenanceEntry[];
  missingAnchors: string[];
  winningDomain: DocumentRetentionDomain | null;
  winningSource: string;
  lockedMinimumUntil: string | null;
  evaluatedAt: string;
}

export interface RetentionCalculationOutput {
  domain: DocumentRetentionDomain;
  status: DocumentRetentionStatus;
  policyId: string | null;
  policyVersion: number | null;
  anchorType: DocumentRetentionAnchorType | null;
  anchorDate: Date | null;
  retentionBaselineAt: Date | null;
  retentionUntil: Date | null;
  lockedMinimumUntil: Date | null;
  source: string;
  resolutionNote: string;
  provenance: RetentionProvenance;
}

export function addUtcDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/**
 * Discovers ALL applicable retention domains for a document so secondary
 * linked-record obligations (e.g., ClinicalEncounter + SalesInvoice) are
 * never ignored.
 */
export function resolveApplicableDomains(input: {
  categoryCode: string;
  hasClinicalLink: boolean;
  hasInvoiceLink: boolean;
  hasProcurementLink: boolean;
  hasCustomerLink: boolean;
}): DocumentRetentionDomain[] {
  const cat = input.categoryCode.trim().toUpperCase();
  const domains: DocumentRetentionDomain[] = [];

  if (input.hasClinicalLink || cat.startsWith('CLINICAL')) {
    domains.push('CLINICAL');
  }
  if (
    input.hasInvoiceLink ||
    cat.includes('INVOICE') ||
    cat.includes('GST') ||
    cat.includes('TAX')
  ) {
    domains.push('TAX_INVOICE');
  }
  if (
    cat.includes('ACCOUNTING') ||
    cat.includes('VOUCHER') ||
    cat.includes('LEDGER')
  ) {
    domains.push('ACCOUNTING');
  }
  if (
    input.hasProcurementLink ||
    cat.includes('SUPPLIER') ||
    cat.includes('PURCHASE') ||
    cat.includes('GRN')
  ) {
    domains.push('PROCUREMENT');
  }
  if (input.hasCustomerLink || cat.includes('CUSTOMER')) {
    domains.push('CUSTOMER');
  }

  if (domains.length === 0) {
    domains.push('GENERAL');
  }
  return domains;
}

export function resolveAnchorDate(
  anchorType: DocumentRetentionAnchorType,
  anchors: RetentionAnchorContext,
): Date | null {
  switch (anchorType) {
    case 'UPLOAD_DATE':
      return anchors.uploadDate ?? null;
    case 'INVOICE_ISSUE_DATE':
      return anchors.invoiceIssueDate ?? null;
    case 'TRANSACTION_COMPLETION_DATE':
      return anchors.transactionCompletionDate ?? null;
    case 'CLINICAL_ENCOUNTER_CLOSED_DATE':
      return anchors.clinicalEncounterClosedDate ?? null;
    case 'FINANCIAL_PERIOD_END':
      return anchors.financialPeriodEnd ?? null;
    case 'OTHER_APPROVED_DATE':
      return anchors.otherApprovedDate ?? null;
  }
}

function selectMatchingPolicy(
  policies: readonly RetentionPolicyCandidate[],
  domain: DocumentRetentionDomain,
  categoryCode: string,
): RetentionPolicyCandidate | null {
  const normCat = categoryCode.trim().toUpperCase();
  const exactCat = policies.find(
    (p) =>
      p.domain === domain && p.categoryCode?.trim().toUpperCase() === normCat,
  );
  if (exactCat) return exactCat;
  const domainMatch = policies.find(
    (p) => !p.categoryCode && p.domain === domain,
  );
  if (domainMatch) return domainMatch;
  return null;
}

/**
 * Deterministic multi-domain longest-wins retention calculation.
 * Evaluates every applicable domain independently, fails closed when any
 * required anchor is missing, and never shortens a locked baseline.
 */
export function calculateRetentionSnapshot(
  input: RetentionCalculationInput,
): RetentionCalculationOutput {
  const applicableDomains = resolveApplicableDomains(input);
  const primaryDomain = applicableDomains[0];

  interface CandidateResult {
    domain: DocumentRetentionDomain;
    until: Date;
    anchorType: DocumentRetentionAnchorType;
    anchorDate: Date;
    policyId: string | null;
    policyVersion: number | null;
    source: string;
  }

  const candidates: CandidateResult[] = [];
  const evaluatedObligations: RetentionProvenanceEntry[] = [];
  const missingAnchors: string[] = [];
  let pendingFallbackPolicy: RetentionPolicyCandidate | null = null;

  for (const domain of applicableDomains) {
    const floor = selectMatchingPolicy(
      input.platformFloors,
      domain,
      input.categoryCode,
    );
    const orgPolicy = selectMatchingPolicy(
      input.organizationPolicies,
      domain,
      input.categoryCode,
    );

    if (floor) {
      const floorDays = Math.max(
        floor.minimumRetentionDays ?? 0,
        floor.retentionDays,
      );
      const anchorDate = resolveAnchorDate(floor.anchorType, input.anchors);
      if (!anchorDate) {
        missingAnchors.push(`${domain}:PLATFORM_FLOOR:${floor.anchorType}`);
        if (!pendingFallbackPolicy) pendingFallbackPolicy = floor;
        evaluatedObligations.push({
          domain,
          source: 'PLATFORM_FLOOR',
          policyId: floor.id,
          policyCode: floor.policyCode,
          policyVersion: floor.version,
          anchorType: floor.anchorType,
          anchorDate: null,
          retentionDays: floorDays,
          calculatedUntil: null,
          missingAnchor: true,
        });
      } else {
        const until = addUtcDays(anchorDate, floorDays);
        candidates.push({
          domain,
          until,
          anchorType: floor.anchorType,
          anchorDate,
          policyId: floor.id,
          policyVersion: floor.version,
          source: 'PLATFORM_FLOOR',
        });
        evaluatedObligations.push({
          domain,
          source: 'PLATFORM_FLOOR',
          policyId: floor.id,
          policyCode: floor.policyCode,
          policyVersion: floor.version,
          anchorType: floor.anchorType,
          anchorDate: anchorDate.toISOString(),
          retentionDays: floorDays,
          calculatedUntil: until.toISOString(),
          missingAnchor: false,
        });
      }
    }

    if (orgPolicy) {
      const orgDays = Math.max(
        orgPolicy.retentionDays,
        orgPolicy.minimumRetentionDays ?? 0,
      );
      const anchorDate = resolveAnchorDate(orgPolicy.anchorType, input.anchors);
      if (!anchorDate) {
        missingAnchors.push(`${domain}:ORG_POLICY:${orgPolicy.anchorType}`);
        if (!pendingFallbackPolicy) pendingFallbackPolicy = orgPolicy;
        evaluatedObligations.push({
          domain,
          source: 'ORG_POLICY',
          policyId: orgPolicy.id,
          policyCode: orgPolicy.policyCode,
          policyVersion: orgPolicy.version,
          anchorType: orgPolicy.anchorType,
          anchorDate: null,
          retentionDays: orgDays,
          calculatedUntil: null,
          missingAnchor: true,
        });
      } else {
        const until = addUtcDays(anchorDate, orgDays);
        candidates.push({
          domain,
          until,
          anchorType: orgPolicy.anchorType,
          anchorDate,
          policyId: orgPolicy.id,
          policyVersion: orgPolicy.version,
          source: 'ORG_POLICY',
        });
        evaluatedObligations.push({
          domain,
          source: 'ORG_POLICY',
          policyId: orgPolicy.id,
          policyCode: orgPolicy.policyCode,
          policyVersion: orgPolicy.version,
          anchorType: orgPolicy.anchorType,
          anchorDate: anchorDate.toISOString(),
          retentionDays: orgDays,
          calculatedUntil: until.toISOString(),
          missingAnchor: false,
        });
      }
    }
  }

  if (
    input.categoryDefaultDays !== null &&
    input.categoryDefaultDays > 0 &&
    input.anchors.uploadDate
  ) {
    const until = addUtcDays(
      input.anchors.uploadDate,
      input.categoryDefaultDays,
    );
    candidates.push({
      domain: primaryDomain,
      until,
      anchorType: 'UPLOAD_DATE',
      anchorDate: input.anchors.uploadDate,
      policyId: null,
      policyVersion: null,
      source: 'CATEGORY_DEFAULT',
    });
    evaluatedObligations.push({
      domain: primaryDomain,
      source: 'CATEGORY_DEFAULT',
      policyId: null,
      policyCode: null,
      policyVersion: null,
      anchorType: 'UPLOAD_DATE',
      anchorDate: input.anchors.uploadDate.toISOString(),
      retentionDays: input.categoryDefaultDays,
      calculatedUntil: until.toISOString(),
      missingAnchor: false,
    });
  }

  const nowIso = new Date().toISOString();

  if (missingAnchors.length > 0) {
    const locked = input.existingLockedMinimumUntil ?? null;
    const source =
      pendingFallbackPolicy?.scope === 'ORGANIZATION'
        ? 'ORG_POLICY'
        : 'PLATFORM_FLOOR';
    return {
      domain: pendingFallbackPolicy?.domain ?? primaryDomain,
      status: 'PENDING_ANCHOR',
      policyId: pendingFallbackPolicy?.id ?? null,
      policyVersion: pendingFallbackPolicy?.version ?? null,
      anchorType: pendingFallbackPolicy?.anchorType ?? null,
      anchorDate: null,
      retentionBaselineAt: null,
      retentionUntil: locked,
      lockedMinimumUntil: locked,
      source,
      resolutionNote: `Waiting for required retention anchor(s): ${missingAnchors.join(', ')}`,
      provenance: {
        applicableDomains,
        evaluatedObligations,
        missingAnchors,
        winningDomain: null,
        winningSource: source,
        lockedMinimumUntil: locked?.toISOString() ?? null,
        evaluatedAt: nowIso,
      },
    };
  }

  if (candidates.length === 0) {
    const locked = input.existingLockedMinimumUntil ?? null;
    if (locked !== null) {
      return {
        domain: primaryDomain,
        status: 'ASSIGNED',
        policyId: null,
        policyVersion: null,
        anchorType: null,
        anchorDate: null,
        retentionBaselineAt: null,
        retentionUntil: locked,
        lockedMinimumUntil: locked,
        source: 'LOCKED_BASELINE',
        resolutionNote: `No active policy; preserved locked retention baseline (${locked.toISOString()})`,
        provenance: {
          applicableDomains,
          evaluatedObligations,
          missingAnchors,
          winningDomain: primaryDomain,
          winningSource: 'LOCKED_BASELINE',
          lockedMinimumUntil: locked.toISOString(),
          evaluatedAt: nowIso,
        },
      };
    }

    return {
      domain: primaryDomain,
      status: 'UNASSIGNED',
      policyId: null,
      policyVersion: null,
      anchorType: null,
      anchorDate: null,
      retentionBaselineAt: null,
      retentionUntil: null,
      lockedMinimumUntil: null,
      source: 'UNASSIGNED',
      resolutionNote:
        'No active retention policy, platform floor, or category default configured; fail-closed',
      provenance: {
        applicableDomains,
        evaluatedObligations,
        missingAnchors,
        winningDomain: null,
        winningSource: 'UNASSIGNED',
        lockedMinimumUntil: null,
        evaluatedAt: nowIso,
      },
    };
  }

  let winner = candidates[0];
  for (let i = 1; i < candidates.length; i += 1) {
    if (candidates[i].until.getTime() > winner.until.getTime()) {
      winner = candidates[i];
    }
  }

  const existingLocked = input.existingLockedMinimumUntil ?? null;
  const preservedLockedBaseline =
    existingLocked !== null &&
    existingLocked.getTime() > winner.until.getTime();
  const effectiveUntil = preservedLockedBaseline
    ? existingLocked
    : winner.until;
  const winningSource = preservedLockedBaseline
    ? 'LOCKED_BASELINE'
    : winner.source;

  return {
    domain: winner.domain,
    status: 'ASSIGNED',
    policyId: winner.policyId,
    policyVersion: winner.policyVersion,
    anchorType: winner.anchorType,
    anchorDate: winner.anchorDate,
    retentionBaselineAt: winner.anchorDate,
    retentionUntil: effectiveUntil,
    lockedMinimumUntil: effectiveUntil,
    source: winningSource,
    resolutionNote: preservedLockedBaseline
      ? `Preserved locked retention baseline (${effectiveUntil.toISOString()}) over shorter calculated date`
      : `Assigned from ${winner.source} (${winner.domain}) using ${winner.anchorType}`,
    provenance: {
      applicableDomains,
      evaluatedObligations,
      missingAnchors,
      winningDomain: winner.domain,
      winningSource,
      lockedMinimumUntil: effectiveUntil.toISOString(),
      evaluatedAt: nowIso,
    },
  };
}
