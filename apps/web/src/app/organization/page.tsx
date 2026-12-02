'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  GitBranch,
  Layers,
  Loader2,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';

export default function OrganizationOverviewPage() {
  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });

  const orgQuery = useQuery({
    queryKey: ['organization-current'],
    queryFn: orgApi.getCurrentOrganization,
  });

  const ctx = ctxQuery.data;
  const permissions = new Set(ctx?.permissions ?? []);
  const canCreateBranch =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.BRANCHES_CREATE);
  const canUpdateOrg =
    ctx?.isOwner ||
    ctx?.isSuperAdmin ||
    permissions.has(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE);

  const data = orgQuery.data;

  const usagePercent =
    data?.summary.maxBranches && data.summary.maxBranches > 0
      ? Math.min(
          100,
          Math.round((data.summary.totalBranches / data.summary.maxBranches) * 100),
        )
      : null;

  return (
    <WorkspaceShell
      title={data?.organization.name ?? 'Organization Overview'}
      subtitle={
        data
          ? `${data.organization.legalName ?? data.organization.slug} · ${data.organization.countryCode} (${data.organization.currencyCode})`
          : 'Organization summary, branch capacity, and active modules'
      }
      breadcrumbs={[{ label: 'Organization' }]}
      actions={
        <>
          {canUpdateOrg ? (
            <Link
              href="/organization/settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Settings className="h-3.5 w-3.5" />
              <span>Settings</span>
            </Link>
          ) : null}
          {canCreateBranch ? (
            <Link
              href="/organization/branches/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New branch</span>
            </Link>
          ) : null}
        </>
      }
    >
      {orgQuery.isLoading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#0f2942]" />
        </div>
      ) : orgQuery.error || !data ? (
        <FormAlert
          variant="error"
          message={
            orgQuery.error instanceof ApiClientError
              ? orgQuery.error.message
              : 'Unable to load organization overview.'
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Branches</span>
                <GitBranch className="h-4 w-4 text-[#0f2942]" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {data.summary.totalBranches}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.summary.maxBranches === null
                  ? 'Unlimited plan capacity'
                  : `of ${data.summary.maxBranches} allowed`}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Active Branches</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {data.summary.activeBranches}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Operational locations
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Inactive Branches</span>
                <Building2 className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {data.summary.inactiveBranches}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Deactivated locations
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Employees</span>
                <Users className="h-4 w-4 text-[#0f2942]" />
              </div>
              <p className="mt-2 text-2xl font-semibold text-slate-900">
                {data.summary.totalEmployees}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Active organization members
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Organization Profile
                </h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
                  {data.organization.status}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Display Name</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Legal Name</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.legalName ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Organization Code / Slug</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.code ?? data.organization.slug}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Business Type</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.businessType?.replaceAll('_', ' ') ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">GST Registration</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.isGstRegistered
                      ? `Registered (${data.organization.gstin ?? 'N/A'})`
                      : 'Non-GST Business'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Default Branch</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.defaultBranch
                      ? `${data.organization.defaultBranch.name} (${data.organization.defaultBranch.code})`
                      : 'Not set'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Contact Email / Phone</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {data.organization.contactEmail ?? '—'}
                    {data.organization.contactPhone
                      ? ` · ${data.organization.contactPhone}`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Financial Year &amp; Timezone</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    Month {data.organization.financialYearStartMonth} ·{' '}
                    {data.organization.timezone}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#0f2942]" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Subscription &amp; Capacity
                </h2>
              </div>

              {data.subscription ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {data.subscription.plan.name}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {data.subscription.status}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-slate-600">
                      <span>Branch usage</span>
                      <span className="font-medium text-slate-900">
                        {data.summary.totalBranches} /{' '}
                        {data.summary.maxBranches ?? 'Unlimited'}
                      </span>
                    </div>
                    {usagePercent !== null ? (
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#0f2942]"
                          style={{ width: `${usagePercent}%` }}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No active subscription record found.
                </p>
              )}

              <div className="border-t border-slate-100 pt-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#0f2942]" />
                  <h3 className="text-xs font-semibold text-slate-900">
                    Enabled Modules ({data.enabledModules.length})
                  </h3>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.enabledModules.map((mod) => (
                    <span
                      key={mod}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                    >
                      {mod}
                    </span>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
