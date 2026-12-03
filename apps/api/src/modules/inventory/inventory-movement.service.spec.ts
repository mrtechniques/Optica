import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  computeBatchStatus,
  InventoryMovementService,
} from './inventory-movement.service';

describe('InventoryMovementService', () => {
  const service = new InventoryMovementService();

  it('computes Weighted Average Cost accurately on incremental inbound stock', async () => {
    const branchInventoryUpdate = jest.fn().mockResolvedValue({ id: 'inv-1' });
    const movementCreate = jest.fn().mockResolvedValue({ id: 'mov-1' });

    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'inv-1',
          quantity_on_hand: new Prisma.Decimal('10'),
          reserved_quantity: new Prisma.Decimal('0'),
          average_unit_cost: new Prisma.Decimal('100.00'),
        },
      ]),
      branchInventory: { update: branchInventoryUpdate },
      inventoryMovement: { create: movementCreate },
    } as unknown as Prisma.TransactionClient;

    await service.applyStockMutation(tx, {
      organizationId: 'org-1',
      branchId: 'branch-1',
      variantId: 'var-1',
      movementType: 'STOCK_ADJUSTMENT',
      quantityDelta: new Prisma.Decimal('10'),
      unitCost: new Prisma.Decimal('200.00'),
      reason: 'Inbound valuation test',
    });

    const updateCalls = branchInventoryUpdate.mock.calls as Array<
      [
        {
          data: {
            quantityOnHand: Prisma.Decimal;
            averageUnitCost: Prisma.Decimal;
            totalValuation: Prisma.Decimal;
          };
        },
      ]
    >;
    const updatePayload = updateCalls[0][0].data;
    expect(updatePayload.quantityOnHand.toString()).toBe('20');
    expect(updatePayload.averageUnitCost.toFixed(2)).toBe('150.00');
    expect(updatePayload.totalValuation.toFixed(2)).toBe('3000.00');
    expect(movementCreate).toHaveBeenCalledTimes(1);
  });

  it('rejects stock mutations that would drive available stock negative', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'inv-1',
          quantity_on_hand: new Prisma.Decimal('5'),
          reserved_quantity: new Prisma.Decimal('2'),
          average_unit_cost: new Prisma.Decimal('100.00'),
        },
      ]),
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.applyStockMutation(tx, {
        organizationId: 'org-1',
        branchId: 'branch-1',
        variantId: 'var-1',
        movementType: 'TRANSFER_OUT',
        quantityDelta: new Prisma.Decimal('-4'),
        reason: 'Exceeds available 3',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks outbound saleable movement from an expired batch while reporting EXPIRED status', async () => {
    const pastDate = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    expect(computeBatchStatus(new Prisma.Decimal('10'), pastDate)).toBe(
      'EXPIRED',
    );

    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([
          {
            id: 'inv-1',
            quantity_on_hand: new Prisma.Decimal('10'),
            reserved_quantity: new Prisma.Decimal('0'),
            average_unit_cost: new Prisma.Decimal('400.00'),
          },
        ])
        .mockResolvedValueOnce([
          {
            id: 'batch-1',
            quantity_available: new Prisma.Decimal('10'),
            expiry_date: pastDate,
            status: 'ACTIVE',
          },
        ]),
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.applyStockMutation(tx, {
        organizationId: 'org-1',
        branchId: 'branch-1',
        variantId: 'var-1',
        batchId: 'batch-1',
        movementType: 'TRANSFER_OUT',
        quantityDelta: new Prisma.Decimal('-2'),
        reason: 'Attempted saleable transfer of expired contact lenses',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
