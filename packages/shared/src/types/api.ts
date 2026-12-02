export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  timestamp: string;
  requestId?: string;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    statusCode: number;
    details?: ApiErrorDetail[];
  };
  timestamp: string;
  path: string;
  requestId?: string;
}

export type ServiceHealthState = 'ok' | 'degraded' | 'down';

export interface HealthCheckData {
  status: ServiceHealthState;
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}
