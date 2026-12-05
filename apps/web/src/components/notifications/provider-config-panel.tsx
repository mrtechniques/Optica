'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Button,
  Input,
  NotificationsNav,
  Select,
} from '@/components/notifications/notifications-nav';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { notificationsApi } from '@/lib/notifications-api';

export function ProviderConfigPanel({
  channel,
  adapters,
}: {
  channel: 'EMAIL' | 'SMS' | 'WHATSAPP';
  adapters: string[];
}) {
  const queryClient = useQueryClient();
  const [adapterType, setAdapterType] = useState(adapters[0]);
  const [displayName, setDisplayName] = useState(`${channel} Provider`);
  const [senderName, setSenderName] = useState('OPTICA');
  const [senderAddress, setSenderAddress] = useState('');
  const [senderId, setSenderId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const providersQuery = useQuery({
    queryKey: ['notifications', 'providers'],
    queryFn: () => notificationsApi.listProviders(),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      notificationsApi.upsertProvider({
        channel,
        adapterType,
        displayName,
        isEnabled: true,
        isDefault: true,
        senderName: senderName || undefined,
        senderAddress: senderAddress || undefined,
        senderId: senderId || undefined,
        credentials: apiKey ? { apiKey } : undefined,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Provider configuration saved (credentials encrypted at rest).');
      setApiKey('');
      await queryClient.invalidateQueries({ queryKey: ['notifications', 'providers'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Save failed.');
    },
  });

  const testMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.testProvider(id),
    onSuccess: async (res) => {
      setErrorMsg(null);
      setFeedback(`Connectivity test: ${res.connectivityStatus}`);
      await queryClient.invalidateQueries({ queryKey: ['notifications', 'providers'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Test failed.');
    },
  });

  const rows = (providersQuery.data ?? []).filter((p) => p.channel === channel);

  return (
    <>
      <NotificationsNav />
      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Configured {channel} Providers</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Adapter</th>
                <th className="py-2 pr-3">Credentials</th>
                <th className="py-2 pr-3">Last Test</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{p.displayName}</td>
                  <td className="py-2 pr-3 font-mono">{p.adapterType}</td>
                  <td className="py-2 pr-3">{p.hasCredentials ? 'Encrypted' : 'Mock / None'}</td>
                  <td className="py-2 pr-3">{p.lastTestStatus ?? 'Not tested'}</td>
                  <td className="py-2 text-right">
                    <Button size="sm" variant="outline" onClick={() => testMutation.mutate(p.id)}>
                      Test
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 h-fit">
          <h3 className="text-sm font-semibold">Configure {channel}</h3>
          <Select value={adapterType} onChange={(e) => setAdapterType(e.target.value)}>
            {adapters.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </Select>
          <Input placeholder="Display Name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          <Input placeholder="Sender Name" value={senderName} onChange={(e) => setSenderName(e.target.value)} />
          {channel === 'EMAIL' ? (
            <Input placeholder="Sender Email" value={senderAddress} onChange={(e) => setSenderAddress(e.target.value)} />
          ) : (
            <Input placeholder="Sender ID / Phone Number ID" value={senderId} onChange={(e) => setSenderId(e.target.value)} />
          )}
          <Input
            type="password"
            placeholder="API Key / Token (optional for Mock)"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <Button className="w-full" onClick={() => saveMutation.mutate()}>
            Save Provider
          </Button>
        </div>
      </div>
    </>
  );
}

