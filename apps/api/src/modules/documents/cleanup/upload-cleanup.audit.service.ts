import { Injectable } from '@nestjs/common';
import { AuditService } from '../../../core/audit/audit.service';

export type UploadCleanupAuditAction =
  | 'CLEANUP_REQUESTED'
  | 'CLEANUP_DRY_RUN'
  | 'CLEANUP_BATCH_STARTED'
  | 'UPLOAD_SESSION_CLAIMED'
  | 'UPLOAD_ATTEMPT_CLAIMED'
  | 'STORAGE_OBJECT_DELETED'
  | 'QUOTA_RESERVATION_RELEASED'
  | 'CLEANUP_RETRY_SCHEDULED'
  | 'CLEANUP_FAILED'
  | 'CLEANUP_BATCH_COMPLETED'
  | 'CLEANUP_CLAIM_RECOVERED'
  | 'UPLOAD_ATTEMPT_UNCERTAIN_RECHECKED';

@Injectable()
export class UploadCleanupAuditService {
  constructor(private readonly auditService: AuditService) {}

  async record(params: {
    action: UploadCleanupAuditAction;
    organizationId?: string | null;
    actorUserId?: string | null;
    entityType: string;
    entityId?: string | null;
    jobId?: string | null;
    outcome?: string;
    errorClassification?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.auditService.log({
      organizationId: params.organizationId ?? null,
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      metadata: {
        jobId: params.jobId ?? null,
        outcome: params.outcome ?? 'SUCCESS',
        errorClassification: params.errorClassification ?? null,
        recordedAt: new Date().toISOString(),
        ...(params.metadata ?? {}),
      },
    });
  }
}
