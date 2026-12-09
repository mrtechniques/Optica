import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { DocumentStorageService } from '../storage/storage.service';
import { FileValidationService } from '../validation/file-validation.service';
import { CreateUploadSessionDto } from './dto/upload-session.dto';
import { StorageQuotaService } from './storage-quota.service';

const SESSION_TTL_MS = 15 * 60 * 1000;

@Injectable()
export class UploadSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fileValidation: FileValidationService,
    private readonly quotaService: StorageQuotaService,
    private readonly storageService: DocumentStorageService,
    private readonly auditService: AuditService,
  ) {}

  private computeRequestHash(dto: CreateUploadSessionDto): string {
    const canonical = JSON.stringify({
      title: dto.title.trim(),
      categoryCode: dto.categoryCode.trim().toUpperCase(),
      documentType: dto.documentType.trim().toUpperCase(),
      originalFileName: dto.originalFileName.trim(),
      declaredMimeType: dto.declaredMimeType.trim().toLowerCase(),
      declaredSizeBytes: dto.declaredSizeBytes,
      expectedSha256: dto.expectedSha256?.toLowerCase() ?? null,
      customerId: dto.customerId ?? null,
      patientId: dto.patientId ?? null,
      spectacleOrderId: dto.spectacleOrderId ?? null,
      supplierId: dto.supplierId ?? null,
      salesInvoiceId: dto.salesInvoiceId ?? null,
    });
    return createHash('sha256').update(canonical).digest('hex');
  }

  private async validateTargetRecords(
    organizationId: string,
    dto: CreateUploadSessionDto,
  ): Promise<void> {
    if (dto.customerId) {
      const c = await this.prisma.customer.findFirst({
        where: { id: dto.customerId, organizationId },
        select: { id: true },
      });
      if (!c)
        throw new NotFoundException(
          'Target customer not found in organization',
        );
    }
    if (dto.patientId) {
      const p = await this.prisma.patient.findFirst({
        where: { id: dto.patientId, organizationId },
        select: { id: true },
      });
      if (!p)
        throw new NotFoundException('Target patient not found in organization');
    }
    if (dto.prescriptionId) {
      const rx = await this.prisma.prescription.findFirst({
        where: { id: dto.prescriptionId, organizationId },
        select: { id: true },
      });
      if (!rx)
        throw new NotFoundException(
          'Target prescription not found in organization',
        );
    }
    if (dto.spectacleOrderId) {
      const so = await this.prisma.spectacleOrder.findFirst({
        where: { id: dto.spectacleOrderId, organizationId },
        select: { id: true },
      });
      if (!so)
        throw new NotFoundException(
          'Target spectacle order not found in organization',
        );
    }
    if (dto.salesInvoiceId) {
      const inv = await this.prisma.salesInvoice.findFirst({
        where: { id: dto.salesInvoiceId, organizationId },
        select: { id: true },
      });
      if (!inv)
        throw new NotFoundException(
          'Target sales invoice not found in organization',
        );
    }
    if (dto.supplierId) {
      const sup = await this.prisma.supplier.findFirst({
        where: { id: dto.supplierId, organizationId },
        select: { id: true },
      });
      if (!sup)
        throw new NotFoundException(
          'Target supplier not found in organization',
        );
    }
    if (dto.purchaseOrderId) {
      const po = await this.prisma.purchaseOrder.findFirst({
        where: { id: dto.purchaseOrderId, organizationId },
        select: { id: true },
      });
      if (!po)
        throw new NotFoundException(
          'Target purchase order not found in organization',
        );
    }
    if (dto.grnId) {
      const grn = await this.prisma.goodsReceivedNote.findFirst({
        where: { id: dto.grnId, organizationId },
        select: { id: true },
      });
      if (!grn)
        throw new NotFoundException('Target GRN not found in organization');
    }
  }

  async createSession(params: {
    organizationId: string;
    branchId: string | null;
    actorUserId: string;
    dto: CreateUploadSessionDto;
    requestId?: string;
    ipAddress?: string;
  }) {
    const { organizationId, branchId, actorUserId, dto } = params;
    const requestHash = this.computeRequestHash(dto);

    if (dto.idempotencyKey) {
      const existing = await this.prisma.documentUploadSession.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
      });
      if (existing) {
        if (existing.requestHash && existing.requestHash !== requestHash) {
          throw new ConflictException(
            'Idempotency key has already been used with a different upload payload',
          );
        }
        return this.sanitizeSessionResponse(existing);
      }
    }

    await this.validateTargetRecords(organizationId, dto);

    const precheck = await this.fileValidation.precheckUploadMetadata({
      organizationId,
      categoryCode: dto.categoryCode,
      originalFileName: dto.originalFileName,
      declaredMimeType: dto.declaredMimeType,
      declaredSizeBytes: dto.declaredSizeBytes,
    });

    try {
      await this.quotaService.reserveStorage(
        organizationId,
        dto.declaredSizeBytes,
      );
      await this.auditService.log({
        organizationId,
        branchId,
        actorUserId,
        action: 'DOCUMENT_QUOTA_RESERVED',
        entityType: 'DocumentUploadSession',
        metadata: { reservedBytes: dto.declaredSizeBytes },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
    } catch (err) {
      await this.auditService.log({
        organizationId,
        branchId,
        actorUserId,
        action: 'DOCUMENT_QUOTA_REJECTED',
        entityType: 'DocumentUploadSession',
        metadata: { requestedBytes: dto.declaredSizeBytes },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
      throw err;
    }

    const storageKey = this.storageService.generateKey({
      organizationId,
      versionNumber: 1,
      extension: precheck.extension,
    });

    const targetMetadata = {
      documentType: dto.documentType.trim().toUpperCase(),
      visibility: dto.visibility ?? 'ORGANIZATION',
      description: dto.description?.trim() ?? null,
      customerId: dto.customerId ?? null,
      patientId: dto.patientId ?? null,
      prescriptionId: dto.prescriptionId ?? null,
      encounterId: dto.encounterId ?? null,
      appointmentId: dto.appointmentId ?? null,
      spectacleOrderId: dto.spectacleOrderId ?? null,
      salesInvoiceId: dto.salesInvoiceId ?? null,
      supplierId: dto.supplierId ?? null,
      purchaseOrderId: dto.purchaseOrderId ?? null,
      grnId: dto.grnId ?? null,
      opticalCalculationId: dto.opticalCalculationId ?? null,
      supportTicketId: dto.supportTicketId ?? null,
    };

    try {
      const session = await this.prisma.documentUploadSession.create({
        data: {
          organizationId,
          branchId,
          storageProvider: this.storageService.getProviderName(),
          storageKey,
          expectedMimeType: precheck.normalizedMimeType,
          reservedBytes: BigInt(dto.declaredSizeBytes),
          expectedSha256: dto.expectedSha256?.toLowerCase() ?? null,
          idempotencyKey: dto.idempotencyKey ?? null,
          requestHash,
          categoryCode: precheck.policy.categoryCode,
          title: dto.title.trim(),
          originalFileName: precheck.safeFileName,
          metadata: targetMetadata,
          status: 'RESERVED',
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
          createdById: actorUserId,
        },
      });

      await this.auditService.log({
        organizationId,
        branchId,
        actorUserId,
        action: 'DOCUMENT_UPLOAD_SESSION_CREATED',
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        metadata: {
          categoryCode: session.categoryCode,
          reservedBytes: dto.declaredSizeBytes,
        },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });

      return this.sanitizeSessionResponse(session);
    } catch (err) {
      await this.quotaService.releaseReservation(
        organizationId,
        BigInt(dto.declaredSizeBytes),
      );
      throw err;
    }
  }

  async getSession(organizationId: string, sessionId: string) {
    const session = await this.prisma.documentUploadSession.findFirst({
      where: { id: sessionId, organizationId },
    });
    if (!session) {
      throw new NotFoundException('Upload session not found');
    }
    return this.sanitizeSessionResponse(session);
  }

  async cancelSession(params: {
    organizationId: string;
    actorUserId: string;
    sessionId: string;
    requestId?: string;
    ipAddress?: string;
  }) {
    const session = await this.prisma.documentUploadSession.findFirst({
      where: { id: params.sessionId, organizationId: params.organizationId },
    });
    if (!session) {
      throw new NotFoundException('Upload session not found');
    }
    if (session.createdById && session.createdById !== params.actorUserId) {
      throw new ForbiddenException('Only the session initiator may cancel it');
    }
    if (session.status === 'COMPLETED') {
      throw new BadRequestException(
        'Completed upload session cannot be cancelled',
      );
    }
    if (session.status === 'CANCELLED') {
      return this.sanitizeSessionResponse(session);
    }

    const updated = await this.prisma.documentUploadSession.updateMany({
      where: {
        id: session.id,
        organizationId: params.organizationId,
        status: { in: ['RESERVED', 'UPLOADING'] },
      },
      data: { status: 'CANCELLED' },
    });

    if (updated.count > 0) {
      await this.quotaService.releaseReservation(
        params.organizationId,
        session.reservedBytes,
      );
      await this.storageService
        .deleteObject(session.storageKey)
        .catch(() => undefined);

      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_UPLOAD_CANCELLED',
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_QUOTA_RELEASED',
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        metadata: { releasedBytes: Number(session.reservedBytes) },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
    }

    return this.getSession(params.organizationId, session.id);
  }

  sanitizeSessionResponse(session: {
    id: string;
    organizationId: string;
    branchId: string | null;
    documentId: string | null;
    expectedMimeType: string;
    reservedBytes: bigint;
    categoryCode: string | null;
    title: string | null;
    originalFileName: string | null;
    status: string;
    expiresAt: Date;
    completedAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: session.id,
      organizationId: session.organizationId,
      branchId: session.branchId,
      documentId: session.documentId,
      expectedMimeType: session.expectedMimeType,
      reservedBytes: Number(session.reservedBytes),
      categoryCode: session.categoryCode,
      title: session.title,
      originalFileName: session.originalFileName,
      status: session.status,
      expiresAt: session.expiresAt,
      completedAt: session.completedAt,
      createdAt: session.createdAt,
    };
  }
}
