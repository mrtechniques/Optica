import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

interface SequenceRow {
  prefix: string;
  allocated: number;
  padding: number;
}

@Injectable()
export class CustomerNumberService {
  constructor(private readonly prisma: PrismaService) {}

  async allocateNextCustomerNumber(
    organizationId: string,
    tx?: Prisma.TransactionClient,
    options?: { prefix?: string; padding?: number },
  ): Promise<string> {
    const client = tx ?? this.prisma;
    const prefix = (options?.prefix?.trim().toUpperCase() || 'CUS').slice(
      0,
      16,
    );
    const padding = options?.padding ?? 6;

    const rows = await client.$queryRaw<SequenceRow[]>`
      INSERT INTO "customer_number_sequences" ("organization_id", "prefix", "next_number", "padding", "updated_at")
      VALUES (${organizationId}::uuid, ${prefix}, 2, ${padding}, CURRENT_TIMESTAMP)
      ON CONFLICT ("organization_id")
      DO UPDATE SET
        "next_number" = "customer_number_sequences"."next_number" + 1,
        "updated_at" = CURRENT_TIMESTAMP
      RETURNING "prefix", ("next_number" - 1) AS "allocated", "padding"
    `;

    const row = rows[0];
    const numberStr = String(row.allocated).padStart(row.padding, '0');
    return `${row.prefix}-${numberStr}`;
  }
}
