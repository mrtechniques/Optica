'use client';

import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  ClipboardList,
  Eye,
  FileCheck,
  Loader2,
  Settings,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function ClinicDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'dashboard'],
    queryFn: () => clinicApi.getDashboard(),
  });

  const navCards = [
    {
      title: 'Patients',
      description: 'Clinical patient registry, representatives, and history',
      href: '/organization/clinic/patients',
      icon: Users,
    },
    {
      title: 'Appointments',
      description: 'Schedule, reschedule, and check-in clinic visits',
      href: '/organization/clinic/appointments',
      icon: Calendar,
    },
    {
      title: 'Reception Queue',
      description: 'Live branch waiting queue and walk-in check-in',
      href: '/organization/clinic/queue',
      icon: ClipboardList,
    },
    {
      title: 'Optometrist Workspace',
      description: 'Visual acuity, objective & subjective refraction, measurements',
      href: '/organization/clinic/workspace',
      icon: Eye,
    },
    {
      title: 'Prescriptions',
      description: 'In-house prescriptions and verified external prescriptions',
      href: '/organization/clinic/prescriptions',
      icon: FileCheck,
    },
    {
      title: 'Clinic Settings',
      description: 'Default durations, prescription validity, and queue prefix',
      href: '/organization/clinic/settings',
      icon: Settings,
    },
  ];

  return (
    <WorkspaceShell
      title="Clinic & Eye Testing"
      subtitle="Live branch appointments, waiting queue, clinical encounters, and optical prescriptions."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic' },
      ]}
      actions={
        <Link
          href="/organization/clinic/appointments/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <Calendar className="h-4 w-4" />
          Book Appointment
        </Link>
      }
    >
      <div className="space-y-6">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Unable to load clinic dashboard'
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          data && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium uppercase text-slate-500">
                  Today Appointments
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {data.todaysAppointments}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium uppercase text-slate-500">
                  Waiting in Queue
                </p>
                <p className="mt-2 text-2xl font-bold text-amber-700">
                  {data.waitingQueue}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium uppercase text-slate-500">
                  In Consultation
                </p>
                <p className="mt-2 text-2xl font-bold text-teal-700">
                  {data.inProgressEncounters}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium uppercase text-slate-500">
                  Completed Today
                </p>
                <p className="mt-2 text-2xl font-bold text-emerald-700">
                  {data.completedEncountersToday}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-medium uppercase text-slate-500">
                  Rx Issued Today
                </p>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {data.issuedPrescriptionsToday}
                </p>
              </div>
            </div>
          )
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {navCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-teal-300 hover:shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-teal-50 p-2.5 text-teal-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {card.title}
                    </h3>
                    <p className="text-xs text-slate-500">{card.description}</p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </WorkspaceShell>
  );
}
