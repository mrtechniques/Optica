import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { FileSignatureInspector } from './file-signature.inspector';
import {
  ALLOWED_MIME_EXTENSIONS,
  BLOCKED_EXTENSIONS,
  CategoryUploadPolicy,
  DEFAULT_CATEGORY_POLICIES,
  GLOBAL_MAX_UPLOAD_BYTES,
  normalizeSafeFileName,
} from './file-type-policy';

export interface FileValidationPrecheckInput {
  organizationId: string;
  categoryCode: string;
  originalFileName: string;
  declaredMimeType: string;
  declaredSizeBytes: number;
}

export interface FileValidationPrecheckResult {
  policy: CategoryUploadPolicy;
  safeFileName: string;
  extension: string;
  normalizedMimeType: string;
}

@Injectable()
export class FileValidationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly signatureInspector: FileSignatureInspector,
  ) {}

  async resolveCategoryPolicy(
    organizationId: string,
    categoryCode: string,
  ): Promise<CategoryUploadPolicy> {
    const normalizedCode = categoryCode.trim().toUpperCase();
    const defaultPolicy = DEFAULT_CATEGORY_POLICIES[normalizedCode];

    const dbCategory = await this.prisma.documentCategoryConfig.findFirst({
      where: {
        code: normalizedCode,
        isActive: true,
        OR: [{ organizationId }, { organizationId: null }],
      },
      orderBy: { organizationId: 'desc' },
    });

    if (!defaultPolicy && !dbCategory) {
      throw new BadRequestException(
        `Unsupported or inactive document category: ${normalizedCode}`,
      );
    }

    return (
      defaultPolicy ?? {
        categoryCode: normalizedCode,
        maxBytes: GLOBAL_MAX_UPLOAD_BYTES,
        allowedMimeTypes: Object.keys(ALLOWED_MIME_EXTENSIONS),
        allowEmptyFile: false,
      }
    );
  }

  async precheckUploadMetadata(
    input: FileValidationPrecheckInput,
  ): Promise<FileValidationPrecheckResult> {
    const policy = await this.resolveCategoryPolicy(
      input.organizationId,
      input.categoryCode,
    );

    const { safeFileName, extension } = normalizeSafeFileName(
      input.originalFileName,
    );

    if (!extension || BLOCKED_EXTENSIONS.has(extension)) {
      throw new BadRequestException(
        `File extension .${extension || 'unknown'} is blocked or unsupported`,
      );
    }

    const mime = input.declaredMimeType.trim().toLowerCase();
    const allowedExtensions = ALLOWED_MIME_EXTENSIONS[mime];
    if (!allowedExtensions) {
      throw new BadRequestException(`Unsupported MIME type: ${mime}`);
    }

    if (!allowedExtensions.includes(extension)) {
      throw new BadRequestException(
        `File extension .${extension} does not match declared MIME type ${mime}`,
      );
    }

    if (!policy.allowedMimeTypes.includes(mime)) {
      throw new BadRequestException(
        `MIME type ${mime} is not allowed for category ${policy.categoryCode}`,
      );
    }

    if (
      !Number.isFinite(input.declaredSizeBytes) ||
      input.declaredSizeBytes < 0
    ) {
      throw new BadRequestException('Invalid file size');
    }

    if (input.declaredSizeBytes === 0 && !policy.allowEmptyFile) {
      throw new BadRequestException('Empty files are not permitted');
    }

    const maxAllowed = Math.min(policy.maxBytes, GLOBAL_MAX_UPLOAD_BYTES);
    if (input.declaredSizeBytes > maxAllowed) {
      throw new PayloadTooLargeException(
        `File size exceeds maximum allowed limit (${maxAllowed} bytes) for category ${policy.categoryCode}`,
      );
    }

    return {
      policy,
      safeFileName,
      extension,
      normalizedMimeType: mime,
    };
  }

  validateSignatureAndSize(params: {
    inspectionBuffer: Buffer;
    actualSizeBytes: number;
    expectedMimeType: string;
    policy: CategoryUploadPolicy;
  }): void {
    const maxAllowed = Math.min(
      params.policy.maxBytes,
      GLOBAL_MAX_UPLOAD_BYTES,
    );
    if (params.actualSizeBytes > maxAllowed) {
      throw new PayloadTooLargeException(
        `Streamed file size exceeds maximum allowed limit (${maxAllowed} bytes)`,
      );
    }
    if (params.actualSizeBytes === 0 && !params.policy.allowEmptyFile) {
      throw new BadRequestException('Empty files are not permitted');
    }

    const inspection = this.signatureInspector.inspectBuffer(
      params.inspectionBuffer,
      params.expectedMimeType,
    );
    if (!inspection.valid) {
      throw new BadRequestException(
        inspection.reason ?? 'File signature failed validation',
      );
    }
  }
}
