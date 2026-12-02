import { PrismaService } from '../../database/prisma.service';
import { CustomerDuplicateService } from './customer-duplicate.service';

describe('CustomerDuplicateService', () => {
  it('detects normalized phone, email, and name duplicates within the same organization', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        id: 'cust-1',
        customerNumber: 'CUS-000001',
        firstName: 'Mohammed',
        lastName: 'Sheikh',
        displayName: 'Mohammed Sheikh',
        primaryPhone: '+91 9876543210',
        normalizedPhone: '9876543210',
        secondaryPhone: null,
        normalizedSecondaryPhone: null,
        email: 'mohammed@example.com',
        normalizedEmail: 'mohammed@example.com',
        alternativeEmail: null,
        normalizedAlternativeEmail: null,
        category: 'REGULAR',
        status: 'ACTIVE',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        contacts: [],
      },
    ]);

    const prisma = {
      customer: { findMany },
    } as unknown as PrismaService;

    const service = new CustomerDuplicateService(prisma);
    const res = await service.findPotentialDuplicates('org-1', {
      firstName: 'Mohammed',
      lastName: 'Sheikh',
      primaryPhone: '09876543210',
      email: '  MOHAMMED@example.com  ',
    });

    expect(res.hasDuplicates).toBe(true);
    expect(res.hasExactContactMatch).toBe(true);
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].matchReasons).toEqual(
      expect.arrayContaining(['EXACT_PHONE', 'EXACT_EMAIL', 'EXACT_NAME']),
    );
  });

  it('returns empty matches when no contact or name criteria are provided', async () => {
    const findMany = jest.fn();
    const prisma = {
      customer: { findMany },
    } as unknown as PrismaService;

    const service = new CustomerDuplicateService(prisma);
    const res = await service.findPotentialDuplicates('org-1', {});

    expect(res).toEqual({
      hasDuplicates: false,
      hasExactContactMatch: false,
      matches: [],
    });
    expect(findMany).not.toHaveBeenCalled();
  });
});
