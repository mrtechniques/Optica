'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

export default function OrganizationNewCampaignPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [campaignType, setCampaignType] = useState('PROMOTIONAL');
  const [channel, setChannel] = useState('IN_APP');
  const [messageSubject, setMessageSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/marketing/campaigns', {
        method: 'POST',
        body: {
          name,
          campaignType,
          channel,
          messageSubject,
          messageBody,
        },
      });
      router.push('/organization/marketing/campaigns');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creation failed');
    }
  }

  return (
    <WorkspaceShell title="Create Marketing Campaign">
      <div className="max-w-xl p-6">
        {error ? (
          <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <form
          onSubmit={submit}
          className="space-y-3 rounded-lg border border-slate-200 bg-white p-5"
        >
          <input
            required
            placeholder="Campaign Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={campaignType}
            onChange={(e) => setCampaignType(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="PROMOTIONAL">PROMOTIONAL</option>
            <option value="LOYALTY">LOYALTY</option>
            <option value="BIRTHDAY">BIRTHDAY</option>
            <option value="WIN_BACK">WIN_BACK</option>
          </select>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="IN_APP">IN_APP</option>
            <option value="EMAIL">EMAIL</option>
            <option value="SMS">SMS</option>
            <option value="WHATSAPP">WHATSAPP</option>
          </select>
          <input
            placeholder="Subject"
            value={messageSubject}
            onChange={(e) => setMessageSubject(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            required
            placeholder="Message body..."
            value={messageBody}
            onChange={(e) => setMessageBody(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Save Draft Campaign
          </button>
        </form>
      </div>
    </WorkspaceShell>
  );
}
