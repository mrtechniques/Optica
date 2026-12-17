import {
  addUtcDays,
  calculateRetentionSnapshot,
  isDomainAnchorCompatible,
  type RetentionAnchorContext,
  type RetentionPolicyCandidate,
} from './retention-calculation.util';

describe('Retention Calculation Engine (Module 19 Phase 6.4.5.2.3)', () => {
  const baseUpload = new Date('2026-01-10T00:00:00.000Z');
  const baseAnchors: RetentionAnchorContext = {
    uploadDate: baseUpload,
    invoiceIssueDate: new Date('2026-01-15T00:00:00.000Z'),
    transactionCompletionDate: new Date('2026-01-20T00:00:00.000Z'),
    clinicalEncounterClosedDate: new Date('2026-01-25T00:00:00.000Z'),
    financialPeriodEnd: new Date('2026-03-31T00:00:00.000Z'),
    otherApprovedDate: new Date('2026-02-01T00:00:00.000Z'),
  };

  it('fails closed as UNASSIGNED when no policy, floor, or category default exists', () => {
    const res = calculateRetentionSnapshot({
      categoryCode: 'GENERAL_DOCUMENT',
      hasClinicalLink: false,
      hasInvoiceLink: false,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [],
      organizationPolicies: [],
      categoryDefaultDays: null,
      anchors: baseAnchors,
    });

    expect(res.status).toBe('UNASSIGNED');
    expect(res.retentionUntil).toBeNull();
    expect(res.source).toBe('UNASSIGNED');
  });

  it('fails closed as PENDING_ANCHOR when a required domain anchor is missing (never substitutes UPLOAD_DATE)', () => {
    const floor: RetentionPolicyCandidate = {
      id: 'floor-1',
      policyCode: 'FLOOR_CLINICAL',
      version: 1,
      scope: 'PLATFORM_FLOOR',
      domain: 'CLINICAL',
      categoryCode: null,
      anchorType: 'CLINICAL_ENCOUNTER_CLOSED_DATE',
      retentionDays: 1095,
      minimumRetentionDays: 1095,
    };

    const res = calculateRetentionSnapshot({
      categoryCode: 'CLINICAL_NOTE',
      hasClinicalLink: true,
      hasInvoiceLink: false,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [floor],
      organizationPolicies: [],
      categoryDefaultDays: null,
      anchors: { uploadDate: baseUpload, clinicalEncounterClosedDate: null },
    });

    expect(res.status).toBe('PENDING_ANCHOR');
    expect(res.retentionUntil).toBeNull();
    expect(res.anchorType).toBe('CLINICAL_ENCOUNTER_CLOSED_DATE');
  });

  it('applies longest-retention-wins across platform floor, org policy, and category default', () => {
    const floor: RetentionPolicyCandidate = {
      id: 'floor-inv',
      policyCode: 'FLOOR_INV',
      version: 1,
      scope: 'PLATFORM_FLOOR',
      domain: 'TAX_INVOICE',
      categoryCode: null,
      anchorType: 'INVOICE_ISSUE_DATE',
      retentionDays: 365,
      minimumRetentionDays: 365,
    };
    const orgPolicy: RetentionPolicyCandidate = {
      id: 'org-inv',
      policyCode: 'ORG_INV',
      version: 2,
      scope: 'ORGANIZATION',
      domain: 'TAX_INVOICE',
      categoryCode: null,
      anchorType: 'FINANCIAL_PERIOD_END',
      retentionDays: 730,
      minimumRetentionDays: 730,
    };

    const res = calculateRetentionSnapshot({
      categoryCode: 'SALES_INVOICE',
      hasClinicalLink: false,
      hasInvoiceLink: true,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [floor],
      organizationPolicies: [orgPolicy],
      categoryDefaultDays: 180,
      anchors: baseAnchors,
    });

    expect(res.status).toBe('ASSIGNED');
    expect(res.source).toBe('ORG_POLICY');
    expect(res.anchorType).toBe('FINANCIAL_PERIOD_END');
    expect(res.policyVersion).toBe(2);
    expect(res.retentionUntil).toEqual(
      addUtcDays(baseAnchors.financialPeriodEnd!, 730),
    );
  });

  it('uses category default when no policy or floor exists', () => {
    const res = calculateRetentionSnapshot({
      categoryCode: 'GENERAL_DOCUMENT',
      hasClinicalLink: false,
      hasInvoiceLink: false,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [],
      organizationPolicies: [],
      categoryDefaultDays: 90,
      anchors: baseAnchors,
    });

    expect(res.status).toBe('ASSIGNED');
    expect(res.source).toBe('CATEGORY_DEFAULT');
    expect(res.retentionUntil).toEqual(addUtcDays(baseUpload, 90));
  });

  it('never shortens existingLockedMinimumUntil and allows extending it', () => {
    const existingLocked = new Date('2035-01-01T00:00:00.000Z');
    const shorterPolicy: RetentionPolicyCandidate = {
      id: 'org-short',
      policyCode: 'ORG_GEN',
      version: 3,
      scope: 'ORGANIZATION',
      domain: 'GENERAL',
      categoryCode: null,
      anchorType: 'UPLOAD_DATE',
      retentionDays: 30,
      minimumRetentionDays: 30,
    };

    const preserved = calculateRetentionSnapshot({
      categoryCode: 'GENERAL_DOCUMENT',
      hasClinicalLink: false,
      hasInvoiceLink: false,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [],
      organizationPolicies: [shorterPolicy],
      categoryDefaultDays: null,
      anchors: baseAnchors,
      existingLockedMinimumUntil: existingLocked,
    });

    expect(preserved.status).toBe('ASSIGNED');
    expect(preserved.retentionUntil).toEqual(existingLocked);
    expect(preserved.lockedMinimumUntil).toEqual(existingLocked);
    expect(preserved.source).toBe('LOCKED_BASELINE');

    const longerPolicy: RetentionPolicyCandidate = {
      ...shorterPolicy,
      version: 4,
      retentionDays: 5000,
      minimumRetentionDays: 5000,
    };
    const extended = calculateRetentionSnapshot({
      categoryCode: 'GENERAL_DOCUMENT',
      hasClinicalLink: false,
      hasInvoiceLink: false,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [],
      organizationPolicies: [longerPolicy],
      categoryDefaultDays: null,
      anchors: baseAnchors,
      existingLockedMinimumUntil: existingLocked,
    });
    expect(extended.retentionUntil).toEqual(addUtcDays(baseUpload, 5000));
    expect(extended.source).toBe('ORG_POLICY');
  });

  it.each([
    ['UPLOAD_DATE', baseAnchors.uploadDate!],
    ['INVOICE_ISSUE_DATE', baseAnchors.invoiceIssueDate!],
    ['TRANSACTION_COMPLETION_DATE', baseAnchors.transactionCompletionDate!],
    [
      'CLINICAL_ENCOUNTER_CLOSED_DATE',
      baseAnchors.clinicalEncounterClosedDate!,
    ],
    ['FINANCIAL_PERIOD_END', baseAnchors.financialPeriodEnd!],
    ['OTHER_APPROVED_DATE', baseAnchors.otherApprovedDate!],
  ] as const)(
    'calculates exact retentionUntil for anchor type %s',
    (anchorType, expectedAnchor) => {
      const policy: RetentionPolicyCandidate = {
        id: `p-${anchorType}`,
        policyCode: `P_${anchorType}`,
        version: 1,
        scope: 'ORGANIZATION',
        domain: 'GENERAL',
        categoryCode: 'GENERAL_DOCUMENT',
        anchorType,
        retentionDays: 100,
        minimumRetentionDays: 100,
      };
      const res = calculateRetentionSnapshot({
        categoryCode: 'GENERAL_DOCUMENT',
        hasClinicalLink: false,
        hasInvoiceLink: false,
        hasProcurementLink: false,
        hasCustomerLink: false,
        platformFloors: [],
        organizationPolicies: [policy],
        categoryDefaultDays: null,
        anchors: baseAnchors,
      });
      expect(res.status).toBe('ASSIGNED');
      expect(res.anchorDate).toEqual(expectedAnchor);
      expect(res.retentionUntil).toEqual(addUtcDays(expectedAnchor, 100));
    },
  );

  it('validates domain-to-anchor compatibility matrix', () => {
    expect(isDomainAnchorCompatible('GENERAL', 'INVOICE_ISSUE_DATE')).toBe(
      false,
    );
    expect(isDomainAnchorCompatible('CLINICAL', 'FINANCIAL_PERIOD_END')).toBe(
      false,
    );
    expect(
      isDomainAnchorCompatible('TAX_INVOICE', 'CLINICAL_ENCOUNTER_CLOSED_DATE'),
    ).toBe(false);
    expect(isDomainAnchorCompatible('TAX_INVOICE', 'INVOICE_ISSUE_DATE')).toBe(
      true,
    );
    expect(
      isDomainAnchorCompatible('CLINICAL', 'CLINICAL_ENCOUNTER_CLOSED_DATE'),
    ).toBe(true);
    expect(
      isDomainAnchorCompatible('PROCUREMENT', 'TRANSACTION_COMPLETION_DATE'),
    ).toBe(true);
  });

  it('evaluates multiple applicable domains independently with different anchors and selects longest-wins with full provenance', () => {
    const clinicalPolicy: RetentionPolicyCandidate = {
      id: 'pol-clin',
      policyCode: 'CLIN_POL',
      version: 1,
      scope: 'ORGANIZATION',
      domain: 'CLINICAL',
      categoryCode: null,
      anchorType: 'CLINICAL_ENCOUNTER_CLOSED_DATE',
      retentionDays: 365,
      minimumRetentionDays: 365,
    };
    const invoiceFloor: RetentionPolicyCandidate = {
      id: 'flr-inv',
      policyCode: 'INV_FLOOR',
      version: 1,
      scope: 'PLATFORM_FLOOR',
      domain: 'TAX_INVOICE',
      categoryCode: null,
      anchorType: 'INVOICE_ISSUE_DATE',
      retentionDays: 1825,
      minimumRetentionDays: 1825,
    };

    const res = calculateRetentionSnapshot({
      categoryCode: 'CLINICAL_NOTE',
      hasClinicalLink: true,
      hasInvoiceLink: true,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [invoiceFloor],
      organizationPolicies: [clinicalPolicy],
      categoryDefaultDays: null,
      anchors: baseAnchors,
    });

    expect(res.status).toBe('ASSIGNED');
    expect(res.domain).toBe('TAX_INVOICE');
    expect(res.anchorType).toBe('INVOICE_ISSUE_DATE');
    expect(res.retentionUntil).toEqual(
      addUtcDays(baseAnchors.invoiceIssueDate!, 1825),
    );
    expect(res.provenance.applicableDomains).toEqual([
      'CLINICAL',
      'TAX_INVOICE',
    ]);
    expect(res.provenance.evaluatedObligations).toHaveLength(2);
    expect(res.provenance.winningDomain).toBe('TAX_INVOICE');
  });

  it('fails closed as PENDING_ANCHOR when a secondary domain anchor is missing', () => {
    const clinicalPolicy: RetentionPolicyCandidate = {
      id: 'pol-clin',
      policyCode: 'CLIN_POL',
      version: 1,
      scope: 'ORGANIZATION',
      domain: 'CLINICAL',
      categoryCode: null,
      anchorType: 'UPLOAD_DATE',
      retentionDays: 365,
      minimumRetentionDays: 365,
    };
    const invoicePolicy: RetentionPolicyCandidate = {
      id: 'pol-inv',
      policyCode: 'INV_POL',
      version: 1,
      scope: 'ORGANIZATION',
      domain: 'TAX_INVOICE',
      categoryCode: null,
      anchorType: 'INVOICE_ISSUE_DATE',
      retentionDays: 1095,
      minimumRetentionDays: 1095,
    };

    const res = calculateRetentionSnapshot({
      categoryCode: 'CLINICAL_NOTE',
      hasClinicalLink: true,
      hasInvoiceLink: true,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [],
      organizationPolicies: [clinicalPolicy, invoicePolicy],
      categoryDefaultDays: null,
      anchors: { uploadDate: baseUpload, invoiceIssueDate: null },
    });

    expect(res.status).toBe('PENDING_ANCHOR');
    expect(res.provenance.missingAnchors).toContain(
      'TAX_INVOICE:ORG_POLICY:INVOICE_ISSUE_DATE',
    );
  });

  it('preserves ASSIGNED status and LOCKED_BASELINE source when all policies are deactivated after assignment', () => {
    const locked = new Date('2032-01-01T00:00:00.000Z');
    const res = calculateRetentionSnapshot({
      categoryCode: 'GENERAL_DOCUMENT',
      hasClinicalLink: false,
      hasInvoiceLink: false,
      hasProcurementLink: false,
      hasCustomerLink: false,
      platformFloors: [],
      organizationPolicies: [],
      categoryDefaultDays: null,
      anchors: baseAnchors,
      existingLockedMinimumUntil: locked,
    });

    expect(res.status).toBe('ASSIGNED');
    expect(res.source).toBe('LOCKED_BASELINE');
    expect(res.retentionUntil).toEqual(locked);
    expect(res.lockedMinimumUntil).toEqual(locked);
    expect(res.provenance.winningSource).toBe('LOCKED_BASELINE');
  });
});
