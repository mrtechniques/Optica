'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface CampaignRow {
  id: string;
  name: string;
  campaignType: string;
  status: string;
  channel: string;
  _count: { recipients: number };
}

export default function OrganizationMarketingCampaignsPage() {
  const [items, setItems] = useState<CampaignRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<CampaignRow[]>('/marketing/campaigns')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load campaigns',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Marketing Campaigns">
      <div className="space-y-4 p-6">
        <div className="flex justify-end">
          <Link
            href="/organization/marketing/campaigns/new"
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
          >
            + New Campaign
          </Link>
        </div>

        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}

        <div className="space-y-2">
          {items.map((c) => (
            <Link
              key={c.id}
              href={`/organization/marketing/campaigns/${c.id}`}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 text-sm hover:border-slate-400"
            >
              <div>
                <div className="font-semibold">{c.name}</div>
                <div className="text-xs text-slate-500">
                  {c.campaignType} · {c.channel} · {c._count.recipients} sent
                </div>
              </div>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">
                {c.status}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
