'use client';

import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface CampaignDetail {
  id: string;
  name: string;
  status: string;
  channel: string;
  messageBody: string;
}

function CampaignDetailContent() {
  const params = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<CampaignDetail>(`/marketing/campaigns/${params.id}`)
      .then((res) => {
        if (active) setCampaign(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load campaign');
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function act(action: 'approve' | 'execute') {
    setError(null);
    try {
      await apiRequest(`/marketing/campaigns/${params.id}/${action}`, {
        method: 'POST',
      });
      const updated = await apiRequest<CampaignDetail>(
        `/marketing/campaigns/${params.id}`,
      );
      setCampaign(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action}`);
    }
  }

  return (
    <WorkspaceShell title="Campaign Detail">
      <div className="space-y-4 p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        {!campaign ? (
          <div className="text-sm text-slate-500">Loading campaign...</div>
        ) : (
          <div className="max-w-xl space-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm">
            <div className="font-bold">{campaign.name}</div>
            <div className="text-xs text-slate-500">
              Status: {campaign.status} · Channel: {campaign.channel}
            </div>
            <p className="text-xs text-slate-700">{campaign.messageBody}</p>
            <div className="flex gap-2 pt-2">
              {campaign.status === 'DRAFT' ? (
                <button
                  type="button"
                  onClick={() => act('approve')}
                  className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                >
                  Approve & Schedule
                </button>
              ) : null}
              {campaign.status === 'SCHEDULED' ? (
                <button
                  type="button"
                  onClick={() => act('execute')}
                  className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Execute Campaign
                </button>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function OrganizationCampaignDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <CampaignDetailContent />
    </Suspense>
  );
}
