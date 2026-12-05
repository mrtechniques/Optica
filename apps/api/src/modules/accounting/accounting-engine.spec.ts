import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parseDateOnly, toDecimal, toNum } from './accounting-helpers';
import { validateAndComputeLines } from './accounting-posting.service';

describe('Accounting Engine Pure Helpers', () => {
  it('rounds and converts Prisma.Decimal values accurately', () => {
    expect(toDecimal('1234.567').toFixed(2)).toBe('1234.57');
    expect(toNum(new Prisma.Decimal('999.90'))).toBe(999.9);
    expect(toNum(null)).toBe(0);
  });

  it('parses date strings as UTC midnight dates', () => {
    const d = parseDateOnly('2026-04-15T14:30:00Z');
    expect(d.toISOString()).toBe('2026-04-15T00:00:00.000Z');
  });

  it('accepts balanced multi-line double-entry vouchers', () => {
    const result = validateAndComputeLines([
      {
        ledgerAccountId: '11111111-1111-4111-8111-111111111111',
        debitAmount: 1180,
        creditAmount: 0,
      },
      {
        ledgerAccountId: '22222222-2222-4222-8222-222222222222',
        debitAmount: 0,
        creditAmount: 1000,
      },
      {
        ledgerAccountId: '33333333-3333-4333-8333-333333333333',
        debitAmount: 0,
        creditAmount: 90,
      },
      {
        ledgerAccountId: '44444444-4444-4444-8444-444444444444',
        debitAmount: 0,
        creditAmount: 90,
      },
    ]);

    expect(result.totalDebit.toFixed(2)).toBe('1180.00');
    expect(result.totalCredit.toFixed(2)).toBe('1180.00');
    expect(result.validatedLines).toHaveLength(4);
  });

  it('rejects unbalanced vouchers', () => {
    expect(() =>
      validateAndComputeLines([
        {
          ledgerAccountId: '11111111-1111-4111-8111-111111111111',
          debitAmount: 1000,
          creditAmount: 0,
        },
        {
          ledgerAccountId: '22222222-2222-4222-8222-222222222222',
          debitAmount: 0,
          creditAmount: 999.99,
        },
      ]),
    ).toThrow(BadRequestException);
  });

  it('rejects a line with both debit and credit amounts', () => {
    expect(() =>
      validateAndComputeLines([
        {
          ledgerAccountId: '11111111-1111-4111-8111-111111111111',
          debitAmount: 500,
          creditAmount: 500,
        },
        {
          ledgerAccountId: '22222222-2222-4222-8222-222222222222',
          debitAmount: 0,
          creditAmount: 0,
        },
      ]),
    ).toThrow(BadRequestException);
  });
});
