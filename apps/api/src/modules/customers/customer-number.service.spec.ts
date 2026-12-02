import { PrismaService } from '../../database/prisma.service';
import { CustomerNumberService } from './customer-number.service';

describe('CustomerNumberService', () => {
  it('allocates zero-padded organization-scoped customer numbers from SQL sequence', async () => {
    const queryRaw = jest
      .fn()
      .mockResolvedValueOnce([{ prefix: 'CUS', allocated: 1, padding: 6 }])
      .mockResolvedValueOnce([{ prefix: 'ABC', allocated: 42, padding: 5 }]);

    const prisma = {
      $queryRaw: queryRaw,
    } as unknown as PrismaService;

    const service = new CustomerNumberService(prisma);

    const first = await service.allocateNextCustomerNumber(
      '11111111-1111-4111-8111-111111111111',
    );
    const second = await service.allocateNextCustomerNumber(
      '22222222-2222-4222-8222-222222222222',
      undefined,
      { prefix: 'abc', padding: 5 },
    );

    expect(first).toBe('CUS-000001');
    expect(second).toBe('ABC-00042');
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });
});
