import { apiRequest } from './api-client';
import type { PaginatedResponse } from './catalog-inventory-api';

export interface SpectacleOrdersDashboard {
  activeOrders: number;
  awaitingMeasurements: number;
  readyForLab: number;
  inLab: number;
  qualityCheck: number;
  readyForCollection: number;
  delivered: number;
  remakeCases: number;
}

export interface SpectacleOrderSummary {
  id: string;
  orderNumber: string;
  orderType: string;
  orderSource: string;
  status: string;
  priority: string;
  orderDate: string;
  expectedCompletionDate: string | null;
  deliveryDate: string | null;
  customer: { id: string; displayName: string; customerNumber: string } | null;
  wearerCustomer: { id: string; displayName: string } | null;
  patient: { id: string; patientNumber: string; firstName: string; lastName: string | null } | null;
  sale: { id: string; saleNumber: string; paymentStatus: string } | null;
}

export interface OpticalLaboratoryItem {
  id: string;
  laboratoryCode: string;
  name: string;
  city: string | null;
  phone: string | null;
  standardTurnaroundDays: number;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  _count?: { laboratoryOrders: number };
}

export interface LaboratoryOrderItem {
  id: string;
  labOrderNumber: string;
  status: string;
  dispatchDate: string | null;
  expectedReturnDate: string | null;
  actualReturnDate: string | null;
  laboratory: { id: string; laboratoryCode: string; name: string };
  spectacleOrder: { id: string; orderNumber: string; status: string };
  items?: Array<Record<string, unknown>>;
  history?: Array<Record<string, unknown>>;
}

export const spectacleOrdersApi = {
  getDashboard() {
    return apiRequest<SpectacleOrdersDashboard>('/spectacle-orders/dashboard');
  },

  listOrders(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<SpectacleOrderSummary>>(
      `/spectacle-orders${suffix}`,
    );
  },

  getOrder(id: string) {
    return apiRequest<
      SpectacleOrderSummary & {
        frameSelection: Record<string, unknown> | null;
        lensConfigurations: Array<Record<string, unknown>>;
        prescriptionSnapshot: Record<string, unknown> | null;
        fittingMeasurements: Array<Record<string, unknown>>;
        laboratoryOrders: LaboratoryOrderItem[];
        qualityInspections: Array<Record<string, unknown>>;
        assembly: Record<string, unknown> | null;
        deliveries: Array<Record<string, unknown>>;
        remakes: Array<Record<string, unknown>>;
        warranties: Array<Record<string, unknown>>;
      }
    >(`/spectacle-orders/${id}`);
  },

  createOrder(body: Record<string, unknown>) {
    return apiRequest<SpectacleOrderSummary>('/spectacle-orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  confirmOrder(id: string) {
    return apiRequest<SpectacleOrderSummary>(`/spectacle-orders/${id}/confirm`, {
      method: 'POST',
    });
  },

  cancelOrder(id: string) {
    return apiRequest<SpectacleOrderSummary>(`/spectacle-orders/${id}/cancel`, {
      method: 'POST',
    });
  },

  selectFrame(orderId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/spectacle-orders/${orderId}/frame`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  addLens(orderId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/spectacle-orders/${orderId}/lenses`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  addMeasurement(orderId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/spectacle-orders/${orderId}/measurements`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  recordInspection(orderId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/spectacle-orders/${orderId}/inspection`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  recordAssembly(orderId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/spectacle-orders/${orderId}/assembly`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  completeDelivery(orderId: string, body: Record<string, unknown>) {
    return apiRequest<Record<string, unknown>>(
      `/spectacle-orders/${orderId}/delivery`,
      { method: 'POST', body: JSON.stringify(body) },
    );
  },

  listLaboratories(params?: Record<string, string | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: OpticalLaboratoryItem[] }>(
      `/laboratories${suffix}`,
    );
  },

  getLaboratory(id: string) {
    return apiRequest<
      OpticalLaboratoryItem & {
        laboratoryOrders: LaboratoryOrderItem[];
      }
    >(`/laboratories/${id}`);
  },

  createLaboratory(body: Record<string, unknown>) {
    return apiRequest<OpticalLaboratoryItem>('/laboratories', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  listLabOrders(params?: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params ?? {}).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<LaboratoryOrderItem>>(
      `/lab-orders${suffix}`,
    );
  },

  getLabOrder(id: string) {
    return apiRequest<LaboratoryOrderItem>(`/lab-orders/${id}`);
  },

  createLabOrder(body: Record<string, unknown>) {
    return apiRequest<LaboratoryOrderItem>('/lab-orders', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  dispatchLabOrder(id: string) {
    return apiRequest<LaboratoryOrderItem>(`/lab-orders/${id}/dispatch`, {
      method: 'POST',
    });
  },

  receiveLabOrder(id: string, body: Record<string, unknown>) {
    return apiRequest<LaboratoryOrderItem>(`/lab-orders/${id}/receive`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
