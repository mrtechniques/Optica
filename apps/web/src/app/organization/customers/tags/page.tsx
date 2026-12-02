'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Plus, Tag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { customersApi } from '@/lib/customers-api';

export default function CustomerTagsPage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0f2942');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tagsQuery = useQuery({
    queryKey: ['customer-tags'],
    queryFn: customersApi.listTags,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      customersApi.createTag({
        name: name.trim(),
        color: color.trim() || '#0f2942',
        description: description.trim() || undefined,
      }),
    onSuccess: async (created) => {
      setName('');
      setDescription('');
      setErrorMsg(null);
      setFeedback(`Created tag "${created.name}".`);
      await queryClient.invalidateQueries({ queryKey: ['customer-tags'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Failed to create tag.',
      );
    },
  });

  return (
    <WorkspaceShell
      title="Customer CRM Tags"
      subtitle="Organize customer segments across branches without affecting permissions or security roles"
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Customers', href: '/organization/customers' },
        { label: 'Tags' },
      ]}
      actions={
        <Link
          href="/organization/customers"
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Back to Directory
        </Link>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[#0f2942]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Create New Tag
            </h2>
          </div>

          {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}
          {feedback ? (
            <FormAlert variant="success" message={feedback} />
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              createMutation.mutate();
            }}
            className="space-y-3"
          >
            <TextInput
              label="Tag Name *"
              placeholder="e.g. Contact lens customer"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Badge Color
              </label>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-20 rounded border border-slate-300 bg-white p-1"
              />
            </div>
            <TextInput
              label="Description"
              placeholder="Optional CRM segmentation usage"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <button
              type="submit"
              disabled={createMutation.isPending || !name.trim()}
              className="w-full rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
            >
              {createMutation.isPending ? 'Creating...' : 'Create Tag'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Organization Tags
          </h2>
          {tagsQuery.isLoading ? (
            <p className="text-xs text-slate-500">Loading tags...</p>
          ) : (tagsQuery.data ?? []).length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 space-y-2">
              <Tag className="h-6 w-6 text-slate-300 mx-auto" />
              <p>No customer tags created yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {(tagsQuery.data ?? []).map((t) => (
                <div
                  key={t.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 rounded-full"
                        style={{ backgroundColor: t.color || '#0f2942' }}
                      />
                      <span className="text-xs font-semibold text-slate-900">
                        {t.name}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        {t._count?.assignments ?? 0} customers
                      </span>
                    </div>
                    {t.description ? (
                      <p className="text-[11px] text-slate-500 mt-1">
                        {t.description}
                      </p>
                    ) : null}
                  </div>
                  <Link
                    href={`/organization/customers?tagId=${t.id}`}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Filter Customers
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}
