import { API_PREFIX, OPTICA_MODULE_KEYS } from '@optica/shared';
import {
  Activity,
  ArrowRight,
  Building2,
  Eye,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { webEnv } from '@/lib/env';

const FOUNDATION_ITEMS = [
  {
    title: 'Multi-Tenant & Multi-Branch Core',
    description:
      'Strict organization isolation with multi-branch access control, owner visibility, and subscription-governed branch limits.',
    icon: Building2,
  },
  {
    title: 'Authentication & Security',
    description:
      'Email/password, Google OAuth, HTTP-only session cookies, refresh token rotation, invitations, and audit logs.',
    icon: ShieldCheck,
  },
  {
    title: 'Unified Optical & Clinic Platform',
    description:
      'Single application adapting dynamically to organization modules, branch context, and granular permissions.',
    icon: Eye,
  },
  {
    title: 'Versioned API & Module System',
    description: `REST endpoints under ${API_PREFIX} across ${Object.keys(OPTICA_MODULE_KEYS).length} planned core and domain modules.`,
    icon: Layers,
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0f2942] text-white font-semibold tracking-tight">
              O
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-slate-900">
                {webEnv.appName}
              </span>
              <p className="text-xs text-slate-500">
                Optical Retail &amp; Clinic Management SaaS
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              <span>Module 01: Auth &amp; Security</span>
            </div>
            <Link
              href="/login"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1e3a5f]"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
        <section className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1e3a5f]">
                Multi-Tenant SaaS Platform
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                OPTICA Unified Operations Workspace
              </h1>
              <p className="text-sm leading-6 text-slate-600">
                Backend API active at{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                  {webEnv.apiUrl}
                </code>
                . Sign in or register an organization to manage branches, roles,
                and optical clinic operations.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f]"
              >
                <span>Sign in</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/select-organization"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Workspace context</span>
              </Link>
            </div>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {FOUNDATION_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-lg border border-slate-200 bg-slate-50/60 p-5"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0f2942]/10 text-[#0f2942]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </h2>
                  </div>
                  <p className="mt-2.5 text-xs leading-5 text-slate-600">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
