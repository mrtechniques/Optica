import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen flex flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0f2942] text-base font-semibold text-white">
              O
            </div>
            <div>
              <span className="text-lg font-semibold tracking-tight text-slate-900">
                OPTICA
              </span>
              <p className="text-xs text-slate-500">
                Optical Retail &amp; Clinic Platform
              </p>
            </div>
          </Link>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-xs">
          <div className="mb-6 space-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {title}
            </h1>
            <p className="text-sm text-slate-500">{subtitle}</p>
          </div>

          {children}

          {footer ? (
            <div className="mt-6 border-t border-slate-100 pt-5 text-center text-xs text-slate-600">
              {footer}
            </div>
          ) : null}
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Multi-tenant isolated sessions</span>
        </div>
      </div>
    </div>
  );
}
