import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BatchStatus, MovementType, Prisma } from '@prisma/client';

export interface StockMutationInput {
  organizationId: string;
  branchId: string;
  variantId: string;
  batchId?: string | null;
  movementType: MovementType;
  quantityDelta: Prisma.Decimal;
  unitCost?: Prisma.Decimal | null;
  referenceType?: string;
  referenceId?: string;
  referenceNumber?: string;
  reason: string;
  notes?: string | null;
  performedById?: string | null;
  minimumStock?: Prisma.Decimal;
  reorderLevel?: Prisma.Decimal;
  maximumStock?: Prisma.Decimal | null;
  allowExpiredBatchOutbound?: boolean;
}

interface LockedInventoryRow {
  id: string;
  quantity_on_hand: Prisma.Decimal;
  reserved_quantity: Prisma.Decimal;
  average_unit_cost: Prisma.Decimal;
}

interface LockedBatchRow {
  id: string;
  quantity_available: Prisma.Decimal;
  expiry_date: Date | null;
  status: BatchStatus;
}

export function computeBatchStatus(
  quantityAvailable: Prisma.Decimal,
  expiryDate: Date | null,
): BatchStatus {
  if (quantityAvailable.lessThanOrEqualTo(0)) {
    return 'DEPLETED';
  }
  if (expiryDate) {
    const now = new Date();
    const today = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const expiryUtc = new Date(
      Date.UTC(
        expiryDate.getUTCFullYear(),
        expiryDate.getUTCMonth(),
        expiryDate.getUTCDate(),
      ),
    );
    if (expiryUtc.getTime() < today.getTime()) {
      return 'EXPIRED';
    }
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    if (expiryUtc.getTime() - today.getTime() <= thirtyDaysMs) {
      return 'EXPIRING_SOON';
    }
  }
  return 'ACTIVE';
}

@Injectable()
export class InventoryMovementService {
  async applyStockMutation(
    tx: Prisma.TransactionClient,
    input: StockMutationInput,
  ) {
    const newId = randomUUID();

    // Ensure row exists idempotently before acquiring FOR UPDATE row lock
    await tx.$executeRaw`
      INSERT INTO "branch_inventories" (
        "id", "organization_id", "branch_id", "variant_id",
        "quantity_on_hand", "reserved_quantity", "available_quantity",
        "average_unit_cost", "total_valuation", "minimum_stock", "reorder_level",
        "is_active", "created_at", "updated_at"
      )
      VALUES (
        ${newId}::uuid,
        ${input.organizationId}::uuid,
        ${input.branchId}::uuid,
        ${input.variantId}::uuid,
        0, 0, 0, 0, 0, 0, 0,
        true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      )
      ON CONFLICT ("branch_id", "variant_id") DO NOTHING
    `;

    const lockedRows = await tx.$queryRaw<LockedInventoryRow[]>`
      SELECT "id", "quantity_on_hand", "reserved_quantity", "average_unit_cost"
      FROM "branch_inventories"
      WHERE "branch_id" = ${input.branchId}::uuid
        AND "variant_id" = ${input.variantId}::uuid
        AND "organization_id" = ${input.organizationId}::uuid
      FOR UPDATE
    `;

    if (lockedRows.length === 0) {
      throw new NotFoundException(
        'Branch inventory record could not be locked',
      );
    }

    const row = lockedRows[0];
    const qtyBefore = new Prisma.Decimal(row.quantity_on_hand);
    const reserved = new Prisma.Decimal(row.reserved_quantity);
    const oldAvgCost = new Prisma.Decimal(row.average_unit_cost);
    const delta = input.quantityDelta;
    const qtyAfter = qtyBefore.plus(delta);
    const availableAfter = qtyAfter.minus(reserved);

    if (qtyAfter.isNegative() || availableAfter.isNegative()) {
      throw new BadRequestException(
        `Insufficient available stock in branch (available: ${qtyBefore.minus(reserved).toString()}, requested delta: ${delta.toString()})`,
      );
    }

    let nextAvgCost = oldAvgCost;
    let effectiveUnitCost = oldAvgCost;

    if (delta.greaterThan(0)) {
      const inboundCost = input.unitCost ?? oldAvgCost;
      effectiveUnitCost = inboundCost;
      if (qtyBefore.lessThanOrEqualTo(0)) {
        nextAvgCost = inboundCost;
      } else {
        const prevValue = qtyBefore.mul(oldAvgCost);
        const addedValue = delta.mul(inboundCost);
        nextAvgCost = prevValue
          .plus(addedValue)
          .div(qtyAfter)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      }
    } else if (input.unitCost) {
      effectiveUnitCost = input.unitCost;
    }

    const totalCost = delta
      .abs()
      .mul(effectiveUnitCost)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const totalValuation = qtyAfter
      .mul(nextAvgCost)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    // Handle optional batch tracking mutation under row lock
    if (input.batchId) {
      const batchRows = await tx.$queryRaw<LockedBatchRow[]>`
        SELECT "id", "quantity_available", "expiry_date", "status"
        FROM "inventory_batches"
        WHERE "id" = ${input.batchId}::uuid
          AND "organization_id" = ${input.organizationId}::uuid
          AND "branch_id" = ${input.branchId}::uuid
          AND "variant_id" = ${input.variantId}::uuid
        FOR UPDATE
      `;
      if (batchRows.length === 0) {
        throw new NotFoundException(
          'Inventory batch not found for this branch and product variant',
        );
      }

      const batch = batchRows[0];
      const batchAvailBefore = new Prisma.Decimal(batch.quantity_available);
      const batchStatusNow = computeBatchStatus(
        batchAvailBefore,
        batch.expiry_date,
      );

      if (
        delta.isNegative() &&
        !input.allowExpiredBatchOutbound &&
        batchStatusNow === 'EXPIRED'
      ) {
        throw new BadRequestException(
          'Expired inventory batch cannot be issued or dispatched as saleable stock',
        );
      }

      const batchAvailAfter = batchAvailBefore.plus(delta);
      if (batchAvailAfter.isNegative()) {
        throw new BadRequestException(
          `Insufficient quantity in batch (available: ${batchAvailBefore.toString()})`,
        );
      }

      const nextBatchStatus = computeBatchStatus(
        batchAvailAfter,
        batch.expiry_date,
      );

      await tx.inventoryBatch.update({
        where: { id: batch.id },
        data: {
          quantityAvailable: batchAvailAfter,
          status: nextBatchStatus,
        },
      });
    }

    const now = new Date();
    const updatedInventory = await tx.branchInventory.update({
      where: { id: row.id },
      data: {
        quantityOnHand: qtyAfter,
        availableQuantity: availableAfter,
        averageUnitCost: nextAvgCost,
        totalValuation,
        lastMovementAt: now,
        ...(input.minimumStock !== undefined
          ? { minimumStock: input.minimumStock }
          : {}),
        ...(input.reorderLevel !== undefined
          ? { reorderLevel: input.reorderLevel }
          : {}),
        ...(input.maximumStock !== undefined
          ? { maximumStock: input.maximumStock }
          : {}),
      },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId: input.organizationId,
        branchId: input.branchId,
        variantId: input.variantId,
        batchId: input.batchId ?? null,
        movementType: input.movementType,
        quantityChange: delta,
        quantityBefore: qtyBefore,
        quantityAfter: qtyAfter,
        unitCost: effectiveUnitCost,
        totalCost,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        referenceNumber: input.referenceNumber ?? null,
        reason: input.reason,
        notes: input.notes ?? null,
        performedById: input.performedById ?? null,
        occurredAt: now,
      },
    });

    return { inventory: updatedInventory, movement };
  }
}
