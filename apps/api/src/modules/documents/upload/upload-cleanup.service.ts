import { Injectable } from '@nestjs/common';
import { UploadCleanupOrchestratorService } from '../cleanup/upload-cleanup-orchestrator.service';

@Injectable()
export class UploadCleanupService {
  constructor(
    private readonly orchestrator: UploadCleanupOrchestratorService,
  ) {}

  async cleanupExpiredSessions(params?: {
    organizationId?: string;
    dryRun?: boolean;
    gracePeriodMinutes?: number;
  }): Promise<{
    eligibleCount: number;
    cleanedCount: number;
    pendingRetryCount: number;
    releasedBytes: number;
  }> {
    const summary = await this.orchestrator.executeCleanupBatch({
      organizationId: params?.organizationId,
      dryRun: params?.dryRun ?? false,
      gracePeriodMinutes: params?.gracePeriodMinutes ?? 0,
    });

    return {
      eligibleCount: summary.eligibleSessions + summary.eligibleAttempts,
      cleanedCount: summary.cleanedSessions + summary.cleanedAttempts,
      pendingRetryCount: summary.failedCount,
      releasedBytes: summary.releasedQuotaBytes,
    };
  }
}
