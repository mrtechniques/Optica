import { Prisma } from '@prisma/client';
import { LoyaltyProgramService } from './loyalty-program.service';

describe('Module 17 Marketing & Loyalty Engine', () => {
  it('calculates points earned with tier multipliers and maxPointsPerTx cap', () => {
    const svc = new LoyaltyProgramService({} as never, {} as never);

    const basic = svc.calculatePointsForAmount({
      eligibleAmount: new Prisma.Decimal('2550.00'),
      spendPerPoint: new Prisma.Decimal('100.00'),
      pointsPerUnit: 1,
      minPurchaseAmount: new Prisma.Decimal('500.00'),
    });
    expect(basic).toBe(25);

    const goldCapped = svc.calculatePointsForAmount({
      eligibleAmount: new Prisma.Decimal('10000.00'),
      spendPerPoint: new Prisma.Decimal('100.00'),
      pointsPerUnit: 2,
      minPurchaseAmount: new Prisma.Decimal('500.00'),
      maxPointsPerTx: 250,
      tierMultiplier: new Prisma.Decimal('1.50'),
    });
    expect(goldCapped).toBe(250);

    const belowMin = svc.calculatePointsForAmount({
      eligibleAmount: new Prisma.Decimal('400.00'),
      spendPerPoint: new Prisma.Decimal('100.00'),
      pointsPerUnit: 1,
      minPurchaseAmount: new Prisma.Decimal('500.00'),
    });
    expect(belowMin).toBe(0);
  });
});
