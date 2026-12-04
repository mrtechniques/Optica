import { apiRequest } from './api-client';
import type { PaginatedResponse } from './catalog-inventory-api';

export interface ClinicDashboardSummary {
  todaysAppointments: number;
  waitingQueue: number;
  inProgressEncounters: number;
  completedEncountersToday: number;
  issuedPrescriptionsToday: number;
}

export interface ClinicPatientItem {
  id: string;
  patientNumber: string;
  customerId: string | null;
  firstName: string;
  lastName: string | null;
  preferredName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  primaryContact: string | null;
  emergencyContact?: string | null;
  medicalAlertSummary?: string | null;
  status: string;
  createdAt: string;
  customer?: {
    id: string;
    customerNumber: string;
    displayName: string;
    primaryPhone: string | null;
  } | null;
}

export interface ClinicAppointmentItem {
  id: string;
  appointmentNumber: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  appointmentType: string;
  status: string;
  reason: string | null;
  patient: {
    id: string;
    patientNumber: string;
    firstName: string;
    lastName: string | null;
    preferredName: string | null;
    primaryContact: string | null;
  };
  assignedOptometrist?: { id: string; firstName: string; lastName: string } | null;
  assignedDoctor?: { id: string; firstName: string; lastName: string } | null;
  queueEntry?: { id: string; queueNumber: string; status: string } | null;
  encounter?: { id: string; encounterNumber: string; status: string } | null;
}

export interface ClinicQueueItem {
  id: string;
  queueNumber: string;
  queueDate: string;
  status: string;
  checkedInAt: string;
  patient: {
    id: string;
    patientNumber: string;
    firstName: string;
    lastName: string | null;
    preferredName: string | null;
  };
  appointment?: {
    id: string;
    appointmentNumber: string;
    appointmentType: string;
    startTime: string;
  } | null;
}

export interface ClinicEncounterItem {
  id: string;
  encounterNumber: string;
  encounterDate: string;
  encounterType: string;
  status: string;
  chiefComplaint: string | null;
  clinicalNotes: string | null;
  followUpDate: string | null;
  patient: {
    id: string;
    patientNumber: string;
    firstName: string;
    lastName: string | null;
    preferredName: string | null;
    medicalAlertSummary?: string | null;
  };
  visualAcuities?: Array<Record<string, unknown>>;
  refractions?: Array<Record<string, unknown>>;
  measurements?: Array<Record<string, unknown>>;
  prescriptions?: Array<ClinicPrescriptionItem>;
}

export interface ClinicPrescriptionItem {
  id: string;
  prescriptionNumber: string;
  prescriptionType: string;
  status: string;
  issuedDate: string | null;
  expiryDate: string | null;
  clinicalNotes: string | null;
  patient?: {
    id: string;
    patientNumber: string;
    firstName: string;
    lastName: string | null;
    preferredName: string | null;
  };
  items: Array<{
    id: string;
    eye: 'OD' | 'OS' | 'OU';
    sphere: string | null;
    cylinder: string | null;
    axis: number | null;
    add: string | null;
    distancePd: string | null;
    nearPd: string | null;
    lensTypeRecommendation: string | null;
    usageRecommendation: string | null;
  }>;
}

export interface ExternalPrescriptionItem {
  id: string;
  externalPrescriberName: string;
  clinicOrHospitalName: string | null;
  registrationNumber: string | null;
  prescriptionDate: string;
  expiryDate: string | null;
  verificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';
  rejectionReason: string | null;
  measurements: Record<string, unknown>;
  patient?: {
    id: string;
    patientNumber: string;
    firstName: string;
    lastName: string | null;
    preferredName: string | null;
  };
}

export const clinicApi = {
  getDashboard() {
    return apiRequest<ClinicDashboardSummary>('/clinic/dashboard');
  },

  getSettings() {
    return apiRequest<Record<string, unknown>>('/clinic/settings');
  },

  updateSettings(body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>('/clinic/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  listPatients(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<ClinicPatientItem>>(
      `/clinic/patients${suffix}`,
    );
  },

  getPatient(id: string) {
    return apiRequest<
      ClinicPatientItem & {
        representatives: Array<Record<string, unknown>>;
      }
    >(`/clinic/patients/${id}`);
  },

  createPatient(body: Record<string, unknown>) {
    return apiRequest<ClinicPatientItem>('/clinic/patients', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updatePatient(id: string, body: Record<string, unknown>) {
    return apiRequest<ClinicPatientItem>(`/clinic/patients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  getPatientHistory(patientId: string) {
    return apiRequest<Array<Record<string, unknown>>>(
      `/clinic/patients/${patientId}/history`,
    );
  },

  addPatientHistory(patientId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/clinic/patients/${patientId}/history`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  getPatientPrescriptions(patientId: string) {
    return apiRequest<{
      inHouse: ClinicPrescriptionItem[];
      external: ExternalPrescriptionItem[];
    }>(`/clinic/patients/${patientId}/prescriptions`);
  },

  listAppointments(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<ClinicAppointmentItem>>(
      `/clinic/appointments${suffix}`,
    );
  },

  getAppointment(id: string) {
    return apiRequest<ClinicAppointmentItem>(`/clinic/appointments/${id}`);
  },

  createAppointment(body: Record<string, unknown>) {
    return apiRequest<ClinicAppointmentItem>('/clinic/appointments', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  checkInAppointment(id: string) {
    return apiRequest<ClinicAppointmentItem>(
      `/clinic/appointments/${id}/check-in`,
      { method: 'POST' },
    );
  },

  cancelAppointment(id: string, reason: string) {
    return apiRequest<ClinicAppointmentItem>(
      `/clinic/appointments/${id}/cancel`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
  },

  listQueue(params?: { date?: string; status?: string }) {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.status) qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: ClinicQueueItem[] }>(`/clinic/queue${suffix}`);
  },

  walkInCheckIn(body: { patientId: string; assignedClinicianId?: string }) {
    return apiRequest<ClinicQueueItem>('/clinic/queue/walk-in', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  callQueueEntry(id: string) {
    return apiRequest<ClinicQueueItem>(`/clinic/queue/${id}/call`, {
      method: 'POST',
    });
  },

  startQueueConsultation(id: string) {
    return apiRequest<{
      queueEntry: ClinicQueueItem;
      encounter: ClinicEncounterItem;
    }>(`/clinic/queue/${id}/start`, { method: 'POST' });
  },

  listEncounters(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<ClinicEncounterItem>>(
      `/clinic/encounters${suffix}`,
    );
  },

  getEncounter(id: string) {
    return apiRequest<ClinicEncounterItem>(`/clinic/encounters/${id}`);
  },

  updateEncounter(id: string, body: Record<string, unknown>) {
    return apiRequest<ClinicEncounterItem>(`/clinic/encounters/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  completeEncounter(id: string) {
    return apiRequest<ClinicEncounterItem>(`/clinic/encounters/${id}/complete`, {
      method: 'POST',
    });
  },

  recordVisualAcuity(encounterId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/clinic/encounters/${encounterId}/visual-acuity`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  recordRefraction(encounterId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/clinic/encounters/${encounterId}/refraction`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  recordMeasurement(encounterId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/clinic/encounters/${encounterId}/measurements`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  listPrescriptions(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<ClinicPrescriptionItem>>(
      `/clinic/prescriptions${suffix}`,
    );
  },

  getPrescription(id: string) {
    return apiRequest<ClinicPrescriptionItem>(`/clinic/prescriptions/${id}`);
  },

  createPrescription(body: Record<string, unknown>) {
    return apiRequest<ClinicPrescriptionItem>('/clinic/prescriptions', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  issuePrescription(id: string) {
    return apiRequest<ClinicPrescriptionItem>(
      `/clinic/prescriptions/${id}/issue`,
      { method: 'POST' },
    );
  },

  listExternalPrescriptions(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<ExternalPrescriptionItem>>(
      `/clinic/external-prescriptions${suffix}`,
    );
  },

  registerExternalPrescription(body: Record<string, unknown>) {
    return apiRequest<ExternalPrescriptionItem>(
      '/clinic/external-prescriptions',
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  verifyExternalPrescription(id: string) {
    return apiRequest<ExternalPrescriptionItem>(
      `/clinic/external-prescriptions/${id}/verify`,
      { method: 'POST' },
    );
  },

  rejectExternalPrescription(id: string, reason: string) {
    return apiRequest<ExternalPrescriptionItem>(
      `/clinic/external-prescriptions/${id}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
    );
  },
};
