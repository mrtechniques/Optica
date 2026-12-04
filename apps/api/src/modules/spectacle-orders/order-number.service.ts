import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class OrderNumberService {
  constructor(private readonly prisma: PrismaService) {}

  async allocateNext(
    organizationId: string,
    sequenceKey: string,
    prefix: string,
    tx?: Prisma.TransactionClient,
    padding = 6,
  ): Promise<string> {
    const client = tx ?? this.prisma;
    const rows = await client.$queryRaw<Array<{ last_value: number }>>`
      INSERT INTO "spectacle_sequences" (
        "id",
        "organization_id",
        "sequence_key",
        "prefix",
        "last_value",
        "created_at",
        "updated_at"
      )
      VALUES (
        gen_random_uuid(),
        ${organizationId}::uuid,
        ${sequenceKey},
        ${prefix},
        1,
        NOW(),
        NOW()
      )
      ON CONFLICT ("organization_id", "sequence_key")
      DO UPDATE SET
        "last_value" = "spectacle_sequences"."last_value" + 1,
        "updated_at" = NOW()
      RETURNING "last_value"
    `;
    const nextValue = rows[0]?.last_value ?? 1;
    return `${prefix}-${String(nextValue).padStart(padding, '0')}`;
  }
}
