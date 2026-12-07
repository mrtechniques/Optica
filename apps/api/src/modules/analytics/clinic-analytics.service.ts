import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange } from './analytics-helpers';

@Injectable()
export class ClinicAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getClinicAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [appointments, queueEntries, encountersCount] = await Promise.all([
      this.prisma.appointment.findMany({
        where: {
          organizationId,
          ...branchFilter,
          appointmentDate: { gte: range.from, lte: range.to },
        },
        select: {
          id: true,
          branchId: true,
          status: true,
          appointmentType: true,
          appointmentDate: true,
          assignedOptometristId: true,
          branch: { select: { name: true } },
        },
      }),
      this.prisma.clinicQueueEntry.count({
        where: {
          organizationId,
          ...branchFilter,
          queueDate: { gte: range.from, lte: range.to },
          appointmentId: null,
        },
      }),
      this.prisma.clinicalEncounter.count({
        where: {
          organizationId,
          ...branchFilter,
          encounterDate: { gte: range.from, lte: range.to },
        },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    const dailyMap = new Map<string, { date: string; appointments: number }>();
    const branchMap = new Map<
      string,
      { branchId: string; branchName: string; count: number }
    >();
    const clinicianMap = new Map<string, number>();

    for (const apt of appointments) {
      statusCounts[apt.status] = (statusCounts[apt.status] ?? 0) + 1;

      const day = apt.appointmentDate.toISOString().slice(0, 10);
      const d = dailyMap.get(day) ?? { date: day, appointments: 0 };
      d.appointments += 1;
      dailyMap.set(day, d);

      const br = branchMap.get(apt.branchId) ?? {
        branchId: apt.branchId,
        branchName: apt.branch.name,
        count: 0,
      };
      br.count += 1;
      branchMap.set(apt.branchId, br);

      if (apt.assignedOptometristId) {
        clinicianMap.set(
          apt.assignedOptometristId,
          (clinicianMap.get(apt.assignedOptometristId) ?? 0) + 1,
        );
      }
    }

    const total = appointments.length;
    const completed = statusCounts.COMPLETED ?? 0;
    const cancelled = statusCounts.CANCELLED ?? 0;
    const noShow = statusCounts.NO_SHOW ?? 0;

    return {
      summary: {
        totalAppointments: total,
        completedAppointments: completed,
        cancelledAppointments: cancelled,
        noShowAppointments: noShow,
        walkInQueueCount: queueEntries,
        encountersCount,
        completionRatePct:
          total > 0 ? Number(((completed / total) * 100).toFixed(2)) : 0,
        cancellationRatePct:
          total > 0 ? Number(((cancelled / total) * 100).toFixed(2)) : 0,
        noShowRatePct:
          total > 0 ? Number(((noShow / total) * 100).toFixed(2)) : 0,
        privacyNotice:
          'Aggregate operational clinic metrics only; clinical notes & Rx details excluded.',
      },
      statusCounts,
      dailyTrend: Array.from(dailyMap.values()).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
      byBranch: Array.from(branchMap.values()),
      clinicianWorkloadCount: clinicianMap.size,
    };
  }
}
