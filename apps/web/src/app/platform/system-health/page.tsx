'use client';

import { useCallback, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface SystemHealthResponse {
  status: string;
  checkedAt: string;
  environment: string;
  uptimeSeconds: number;
  api: { status: string; nodeVersion: string; rssMb: number; heapUsedMb: number };
  database: {
    status: string;
    latencyMs: number;
    latestMigration: string | null;
    failedMigrationsCount: number;
  };
  redis: { status: string; latencyMs: number };
  queuesAndPipelines: {
    queuedNotifications: number;
    failedNotificationsLast24h: number;
    failedReportJobsLast24h: number;
    bullmq?: { status: string; mode?: string };
  };
  storage?: {
    provider: string;
    status: string;
    usedBytes: number;
    fileCount: number;
  };
  backup?: {
    status: string;
    lastSuccessfulBackupAt: string | null;
    message: string;
  };
  platformSummary: {
    activeOrganizations: number;
    activeSupportSessions: number;
  };
}

export default function PlatformSystemHealthPage() {
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await platformApiRequest<SystemHealthResponse>(
      '/platform/system-health',
    );
    setHealth(res);
  }, []);

  useEffect(() => {
    let active = true;
    platformApiRequest<SystemHealthResponse>('/platform/system-health')
      .then((res) => {
        if (active) setHealth(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load system health',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PlatformShell
      title="System Health & Telemetry"
      subtitle="Live API, PostgreSQL 18, Redis, migrations, and queue pipeline diagnostics"
      actions={
        <button
          type="button"
          onClick={load}
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
        >
          Refresh Checks
        </button>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!health ? (
        <div className="text-sm text-slate-500">Running diagnostics...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Overall Status</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {health.status}
            </div>
            <div className="mt-2 text-xs text-slate-600">
              Env: {health.environment} · Uptime: {health.uptimeSeconds}s
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Node {health.api.nodeVersion} · RSS {health.api.rssMb} MB
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">PostgreSQL 18</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {health.database.status} ({health.database.latencyMs} ms)
            </div>
            <div className="mt-2 truncate font-mono text-xs text-slate-600">
              {health.database.latestMigration ?? 'No migrations found'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Failed migrations: {health.database.failedMigrationsCount}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Redis & Queues</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {health.redis.status} ({health.redis.latencyMs} ms)
            </div>
            <div className="mt-2 text-xs text-slate-600">
              Queued notifications: {health.queuesAndPipelines.queuedNotifications}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              24h failed notifications:{' '}
              {health.queuesAndPipelines.failedNotificationsLast24h} · failed reports:{' '}
              {health.queuesAndPipelines.failedReportJobsLast24h}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Document Storage</div>
            <div className="mt-1 text-xl font-bold text-slate-900">
              {health.storage?.status ?? 'UNKNOWN'} ({health.storage?.provider ?? 'N/A'})
            </div>
            <div className="mt-2 text-xs text-slate-600">
              Used: {((health.storage?.usedBytes ?? 0) / (1024 * 1024)).toFixed(2)} MB
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Files: {health.storage?.fileCount ?? 0}
            </div>
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 md:col-span-2">
            <div className="text-xs font-medium text-amber-800">
              Backup &amp; Disaster Recovery Status
            </div>
            <div className="mt-1 text-lg font-bold text-amber-900">
              {health.backup?.status ?? 'NOT_CONFIGURED'}
            </div>
            <div className="mt-1 text-xs text-amber-800">
              {health.backup?.message ??
                'Backup verification is not configured.'}
            </div>
            <div className="mt-1 text-xs text-amber-700">
              Last Verified Backup:{' '}
              {health.backup?.lastSuccessfulBackupAt ?? 'None / Unknown'}
            </div>
          </div>
        </div>
      )}
    </PlatformShell>
  );
}
