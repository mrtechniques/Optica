import { API_PREFIX, OPTICA_MODULE_KEYS } from '@optica/shared';
import { Activity, Building2, Eye, Layers, ShieldCheck } from 'lucide-react';
import { webEnv } from '@/lib/env';

const FOUNDATION_ITEMS = [
  {
    title: 'Multi-Tenant Architecture',
    description:
      'Modular monolith foundation designed for strict tenant isolation and branch-aware operations.',
    icon: Building2,
  },
  {
    title: 'Unified Optical & Clinic Platform',
    description:
      'Single application adapting dynamically to organization modules, roles, and permissions.',
    icon: Eye,
  },
  {
    title: 'API & Validation Layer',
    description: `Versioned REST API (${API_PREFIX}) with OpenAPI docs, structured logging, and uniform error envelopes.`,
    icon: ShieldCheck,
  },
  {
    title: 'Incremental Module System',
    description: `${Object.keys(OPTICA_MODULE_KEYS).length} planned core and business modules governed by dependency activation rules.`,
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

          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <Activity className="h-3.5 w-3.5 text-emerald-600" />
            <span>Module 00: Platform Foundation</span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
        <section className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1e3a5f]">
              Platform Initialization
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              OPTICA Unified Operations Workspace
            </h1>
            <p className="text-sm leading-6 text-slate-600">
              The monorepo foundation is active. Backend services expose versioned
              REST endpoints under <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">{webEnv.apiUrl}</code>.
              Authentication, tenant management, and domain modules will be enabled
              incrementally per the module roadmap.
            </p>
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
