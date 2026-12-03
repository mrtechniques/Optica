import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

interface SequenceRow {
  prefix: string;
  allocated: number;
  padding: number;
}

@Injectable()
export class CatalogSequenceService {
  constructor(private readonly prisma: PrismaService) {}

  async allocateNext(
    organizationId: string,
    seqKey: string,
    defaultPrefix: string,
    tx?: Prisma.TransactionClient,
    padding = 6,
  ): Promise<string> {
    const client = tx ?? this.prisma;
    const prefix = defaultPrefix.trim().toUpperCase().slice(0, 16);

    const rows = await client.$queryRaw<SequenceRow[]>`
      INSERT INTO "catalog_sequences" ("organization_id", "seq_key", "prefix", "next_number", "padding", "updated_at")
      VALUES (${organizationId}::uuid, ${seqKey}, ${prefix}, 2, ${padding}, CURRENT_TIMESTAMP)
      ON CONFLICT ("organization_id", "seq_key")
      DO UPDATE SET
        "next_number" = "catalog_sequences"."next_number" + 1,
        "updated_at" = CURRENT_TIMESTAMP
      RETURNING "prefix", ("next_number" - 1) AS "allocated", "padding"
    `;

    const row = rows[0];
    return `${row.prefix}-${String(row.allocated).padStart(row.padding, '0')}`;
  }
}
