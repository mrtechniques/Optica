'use client';

import Link from 'next/link';
import { WorkspaceShell } from '@/components/layout/workspace-shell';

const TOOLS = [
  {
    href: '/organization/optical-tools/prescription-calculator',
    title: 'Full Prescription Calculator',
    desc: 'Combined OD/OS spherical equivalent, transposition, and near addition.',
  },
  {
    href: '/organization/optical-tools/spherical-equivalent',
    title: 'Spherical Equivalent',
    desc: 'Calculate SE = Sphere + Cylinder/2 in Diopters.',
  },
  {
    href: '/organization/optical-tools/transposition',
    title: 'Cylinder Transposition',
    desc: 'Convert between plus-cylinder and minus-cylinder notation.',
  },
  {
    href: '/organization/optical-tools/vertex-distance',
    title: 'Vertex Distance Compensation',
    desc: 'Meridian-level vergence conversion F2 = F1 / (1 - d * F1).',
  },
  {
    href: '/organization/optical-tools/near-addition',
    title: 'Near Addition',
    desc: 'Compute near sphere from distance Rx and ADD power.',
  },
  {
    href: '/organization/optical-tools/prism',
    title: 'Prism (Prentice Rule)',
    desc: 'Calculate induced prism diopters and BI/BO/BU/BD direction.',
  },
  {
    href: '/organization/optical-tools/pd-calculator',
    title: 'PD & Optical Centre',
    desc: 'Monocular PD, Frame PD, and horizontal decentration.',
  },
  {
    href: '/organization/optical-tools/frame-measurements',
    title: 'Frame Measurements',
    desc: 'A, DBL, ED, minimum blank size, and fitting height checks.',
  },
  {
    href: '/organization/optical-tools/lens-compatibility',
    title: 'Lens Compatibility',
    desc: 'Index guidance and organization lens catalogue matching.',
  },
  {
    href: '/organization/optical-tools/order-validation',
    title: 'Order Validation',
    desc: 'Pre-lab validation of Module 09 spectacle orders.',
  },
  {
    href: '/organization/optical-tools/history',
    title: 'Calculation History',
    desc: 'Saved calculation audit log and printable reports.',
  },
  {
    href: '/organization/optical-tools/reference',
    title: 'Optical Reference Library',
    desc: 'Formula attributions, units, and sign conventions.',
  },
];

export default function OpticalToolsDashboardPage() {
  return (
    <WorkspaceShell title="Advanced Optical Tools">
      <div className="space-y-4 p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Calculation assistance tools only. Outputs require independent
          verification by a qualified optometrist or dispensing optician before
          clinical prescribing or dispensing.
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className="rounded-lg border border-slate-200 bg-white p-4 hover:border-slate-400"
            >
              <div className="font-semibold text-slate-900">{t.title}</div>
              <div className="mt-1 text-xs text-slate-500">{t.desc}</div>
            </Link>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
