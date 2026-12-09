import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { AuditService } from '../../../core/audit/audit.service';
import { PrismaService } from '../../../database/prisma.service';
import { StorageConfigService } from '../storage/storage-config.service';
import { StorageChecksumMismatchError } from '../storage/storage-errors';
import { DocumentStorageService } from '../storage/storage.service';
import { FileValidationService } from '../validation/file-validation.service';
import { StorageQuotaService } from './storage-quota.service';

const INSPECTION_BUFFER_BYTES = 64 * 1024;

@Injectable()
export class DocumentUploadService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fileValidation: FileValidationService,
    private readonly quotaService: StorageQuotaService,
    private readonly storageService: DocumentStorageService,
    private readonly storageConfig: StorageConfigService,
    private readonly auditService: AuditService,
  ) {}

  async uploadToSession(params: {
    organizationId: string;
    branchId: string | null;
    actorUserId: string;
    sessionId: string;
    stream: Readable;
    requestId?: string;
    ipAddress?: string;
  }) {
    const session = await this.prisma.documentUploadSession.findFirst({
      where: {
        id: params.sessionId,
        organizationId: params.organizationId,
      },
    });
    if (!session) {
      throw new NotFoundException('Upload session not found');
    }
    if (session.createdById && session.createdById !== params.actorUserId) {
      throw new ForbiddenException(
        'Only the initiating user may upload to this session',
      );
    }
    if (
      session.branchId &&
      params.branchId &&
      session.branchId !== params.branchId
    ) {
      throw new ForbiddenException(
        'Active branch context does not match upload session branch',
      );
    }

    if (session.expiresAt <= new Date()) {
      const expiredClaim = await this.prisma.documentUploadSession.updateMany({
        where: {
          id: session.id,
          organizationId: params.organizationId,
          status: 'RESERVED',
        },
        data: { status: 'EXPIRED' },
      });
      if (expiredClaim.count > 0) {
        await this.quotaService.releaseReservation(
          params.organizationId,
          session.reservedBytes,
        );
        await this.auditService.log({
          organizationId: params.organizationId,
          branchId: session.branchId,
          actorUserId: params.actorUserId,
          action: 'DOCUMENT_UPLOAD_EXPIRED',
          entityType: 'DocumentUploadSession',
          entityId: session.id,
          requestId: params.requestId,
          ipAddress: params.ipAddress,
        });
      }
      throw new BadRequestException('Upload session has expired');
    }

    const claim = await this.prisma.documentUploadSession.updateMany({
      where: {
        id: session.id,
        organizationId: params.organizationId,
        status: 'RESERVED',
      },
      data: { status: 'UPLOADING' },
    });

    if (claim.count === 0) {
      throw new ConflictException(
        `Upload session cannot accept upload in status ${session.status}`,
      );
    }

    await this.auditService.log({
      organizationId: params.organizationId,
      branchId: session.branchId,
      actorUserId: params.actorUserId,
      action: 'DOCUMENT_UPLOAD_STARTED',
      entityType: 'DocumentUploadSession',
      entityId: session.id,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
    });

    const categoryCode = session.categoryCode ?? 'GENERAL_DOCUMENT';
    const policy = await this.fileValidation.resolveCategoryPolicy(
      params.organizationId,
      categoryCode,
    );
    const maxAllowedBytes = Math.min(
      policy.maxBytes,
      Number(session.reservedBytes),
    );

    const inspectionChunks: Buffer[] = [];
    let inspectionCaptured = 0;
    let streamedBytes = 0;

    const guardTransform = new Transform({
      transform(chunk: Buffer | string, _encoding, callback) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        streamedBytes += buf.length;
        if (streamedBytes > maxAllowedBytes) {
          callback(
            new PayloadTooLargeException(
              `Streamed upload exceeds reserved/allowed limit (${maxAllowedBytes} bytes)`,
            ),
          );
          return;
        }
        if (inspectionCaptured < INSPECTION_BUFFER_BYTES) {
          const remaining = INSPECTION_BUFFER_BYTES - inspectionCaptured;
          const slice = buf.subarray(0, remaining);
          inspectionChunks.push(slice);
          inspectionCaptured += slice.length;
        }
        callback(null, buf);
      },
    });

    params.stream.on('error', (err) => {
      guardTransform.destroy(err);
    });
    const inspectedStream = params.stream.pipe(guardTransform);

    let putResult: {
      provider: string;
      key: string;
      sizeBytes: number;
      checksumSha256: string;
      integrityStatus: 'VERIFIED' | 'UNVERIFIED';
    };

    try {
      putResult = await this.storageService.putObject({
        key: session.storageKey,
        body: inspectedStream,
        contentType: session.expectedMimeType,
        expectedSha256: session.expectedSha256 ?? undefined,
        overwrite: false,
      });

      const inspectionBuffer = Buffer.concat(inspectionChunks);
      this.fileValidation.validateSignatureAndSize({
        inspectionBuffer,
        actualSizeBytes: putResult.sizeBytes,
        expectedMimeType: session.expectedMimeType,
        policy,
      });
    } catch (err) {
      await this.storageService
        .deleteObject(session.storageKey)
        .catch(() => undefined);
      await this.prisma.documentUploadSession.update({
        where: { id: session.id },
        data: { status: 'FAILED' },
      });
      await this.quotaService.releaseReservation(
        params.organizationId,
        session.reservedBytes,
      );

      if (err instanceof StorageChecksumMismatchError) {
        await this.auditService.log({
          organizationId: params.organizationId,
          branchId: session.branchId,
          actorUserId: params.actorUserId,
          action: 'DOCUMENT_INTEGRITY_FAILED',
          entityType: 'DocumentUploadSession',
          entityId: session.id,
          requestId: params.requestId,
          ipAddress: params.ipAddress,
        });
      }

      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_UPLOAD_FAILED',
        entityType: 'DocumentUploadSession',
        entityId: session.id,
        metadata: {
          reason: err instanceof Error ? err.message : 'Upload failed',
        },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });

      throw err;
    }

    const scannerProvider = this.storageConfig.getScannerProvider();
    const scanStatus =
      scannerProvider === 'clamav' ? 'PENDING' : 'SCAN_NOT_CONFIGURED';
    const docStatus =
      scannerProvider === 'clamav' ? 'PENDING_SCAN' : 'SCAN_NOT_CONFIGURED';

    const meta = (session.metadata as Record<string, unknown> | null) ?? {};
    const docNumber = `DOC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 8).toUpperCase()}`;

    try {
      const document = await this.prisma.$transaction(async (tx) => {
        const created = await tx.document.create({
          data: {
            organizationId: params.organizationId,
            branchId: session.branchId,
            documentNumber: docNumber,
            title:
              session.title ?? session.originalFileName ?? 'Untitled Document',
            description:
              typeof meta.description === 'string' ? meta.description : null,
            categoryCode,
            documentType:
              typeof meta.documentType === 'string'
                ? meta.documentType
                : 'GENERAL',
            mimeType: session.expectedMimeType,
            originalFileName: session.originalFileName ?? 'document',
            storedFileName: path.basename(session.storageKey),
            storageProvider: putResult.provider,
            storageKey: session.storageKey,
            fileSizeBytes: BigInt(putResult.sizeBytes),
            checksumSha256: putResult.checksumSha256,
            scanStatus,
            scanResultMessage:
              scannerProvider === 'disabled'
                ? 'Malware scanner is not configured; file has not been scanned'
                : 'Queued for malware scanning',
            integrityStatus: 'VERIFIED',
            integrityVerifiedAt: new Date(),
            uploadCompletedAt: new Date(),
            status: docStatus,
            visibility:
              (meta.visibility as
                | 'PRIVATE'
                | 'BRANCH'
                | 'ORGANIZATION'
                | 'CLINICAL_RESTRICTED'
                | 'PORTAL_SHARED') ?? 'ORGANIZATION',
            currentVersionNumber: 1,
            uploadedById: params.actorUserId,
            customerId: (meta.customerId as string) ?? null,
            patientId: (meta.patientId as string) ?? null,
            prescriptionId: (meta.prescriptionId as string) ?? null,
            encounterId: (meta.encounterId as string) ?? null,
            appointmentId: (meta.appointmentId as string) ?? null,
            spectacleOrderId: (meta.spectacleOrderId as string) ?? null,
            salesInvoiceId: (meta.salesInvoiceId as string) ?? null,
            supplierId: (meta.supplierId as string) ?? null,
            purchaseOrderId: (meta.purchaseOrderId as string) ?? null,
            grnId: (meta.grnId as string) ?? null,
            opticalCalculationId: (meta.opticalCalculationId as string) ?? null,
            supportTicketId: (meta.supportTicketId as string) ?? null,
          },
        });

        await tx.documentVersion.create({
          data: {
            documentId: created.id,
            versionNumber: 1,
            storageProvider: putResult.provider,
            storageKey: session.storageKey,
            originalFileName: created.originalFileName,
            mimeType: created.mimeType,
            fileSizeBytes: created.fileSizeBytes,
            checksumSha256: created.checksumSha256,
            uploadedById: params.actorUserId,
            changeReason: 'Initial upload',
          },
        });

        await tx.documentUploadSession.update({
          where: { id: session.id },
          data: {
            status: 'COMPLETED',
            documentId: created.id,
            completedAt: new Date(),
          },
        });

        return created;
      });

      await this.quotaService.commitStorage(params.organizationId, {
        reservedBytes: session.reservedBytes,
        actualBytes: BigInt(putResult.sizeBytes),
        incrementFileCount: true,
      });

      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_INTEGRITY_VERIFIED',
        entityType: 'Document',
        entityId: document.id,
        metadata: { sha256: putResult.checksumSha256 },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });
      await this.auditService.log({
        organizationId: params.organizationId,
        branchId: session.branchId,
        actorUserId: params.actorUserId,
        action: 'DOCUMENT_UPLOAD_COMPLETED',
        entityType: 'Document',
        entityId: document.id,
        metadata: {
          uploadSessionId: session.id,
          sizeBytes: putResult.sizeBytes,
          status: document.status,
          scanStatus: document.scanStatus,
        },
        requestId: params.requestId,
        ipAddress: params.ipAddress,
      });

      return {
        documentId: document.id,
        documentNumber: document.documentNumber,
        uploadSessionId: session.id,
        status: document.status,
        scanStatus: document.scanStatus,
        integrityStatus: document.integrityStatus,
        fileSizeBytes: Number(document.fileSizeBytes),
        checksumSha256: document.checksumSha256,
        mimeType: document.mimeType,
        originalFileName: document.originalFileName,
      };
    } catch (err) {
      await this.storageService
        .deleteObject(session.storageKey)
        .catch(() => undefined);
      await this.prisma.documentUploadSession
        .update({
          where: { id: session.id },
          data: { status: 'FAILED' },
        })
        .catch(() => undefined);
      await this.quotaService
        .releaseReservation(params.organizationId, session.reservedBytes)
        .catch(() => undefined);
      throw err;
    }
  }
}
