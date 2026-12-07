'use client';

import { REPORT_CATEGORIES } from '@optica/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  Button,
  Input,
  Select,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { analyticsApi } from '@/lib/analytics-api';

export default function CustomReportBuilderPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('SALES');
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const [isShared, setIsShared] = useState(true);
  const [execResult, setExecResult] = useState<Array<Record<string, unknown>>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const schemaQuery = useQuery({
    queryKey: ['analytics', 'schema'],
    queryFn: () => analyticsApi.getReportSchema(),
  });

  const savedQuery = useQuery({
    queryKey: ['analytics', 'saved-reports'],
    queryFn: () => analyticsApi.listSavedReports(),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      analyticsApi.createSavedReport({
        name,
        category,
        isShared,
        configuration: {
          preset,
          columns: schemaQuery.data?.[category] ?? [],
        },
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback(`Saved report "${name}".`);
      setName('');
      await queryClient.invalidateQueries({ queryKey: ['analytics', 'saved-reports'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Save failed.');
    },
  });

  const runMutation = useMutation({
    mutationFn: (id: string) => analyticsApi.executeSavedReport(id),
    onSuccess: (res) => {
      setErrorMsg(null);
      setFeedback(`Executed report: ${res.rowCount} row(s).`);
      setExecResult(res.rows);
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Execution failed.');
    },
  });

  const cols = execResult.length > 0 ? Object.keys(execResult[0]) : [];

  return (
    <WorkspaceShell
      title="Custom Report Builder"
      subtitle="Build, save & execute controlled reports without arbitrary SQL"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Report Builder' }]}
    >
      <AnalyticsNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
          <h3 className="text-sm font-semibold">New Saved Report</h3>
          <Input placeholder="Report Name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="LAST_7_DAYS">Last 7 Days</option>
            <option value="LAST_30_DAYS">Last 30 Days</option>
            <option value="THIS_MONTH">This Month</option>
            <option value="THIS_FY">This Financial Year</option>
          </Select>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isShared}
              onChange={(e) => setIsShared(e.target.checked)}
            />
            Share with organization
          </label>
          <Button
            className="w-full"
            disabled={!name || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            Save Report
          </Button>
        </div>

        <div className="lg:col-span-2 rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Saved Reports</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Shared</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {(savedQuery.data ?? []).map((r) => (
                <tr key={r.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{r.name}</td>
                  <td className="py-2 pr-3">{r.category}</td>
                  <td className="py-2 pr-3">{r.isShared ? 'Yes' : 'Private'}</td>
                  <td className="py-2 text-right">
                    <Button size="sm" variant="outline" onClick={() => runMutation.mutate(r.id)}>
                      Execute
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {execResult.length > 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
          <h3 className="text-sm font-semibold mb-3">Execution Output</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                {cols.map((c) => (
                  <th key={c} className="py-2 pr-3">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {execResult.map((row, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  {cols.map((c) => (
                    <td key={c} className="py-2 pr-3">{String(row[c] ?? '-')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
