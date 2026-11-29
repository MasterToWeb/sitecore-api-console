import type { FormValues } from '@/lib/api-registry';
import type {
  ApiErrorBody,
  CliImportRequest,
  ConnectInput,
  CreateSliceRunInput,
  DeviceFlowStart,
  DevicePollResult,
  EnvironmentInput,
  EnvironmentSummary,
  ExecuteResponse,
  SliceRun,
  SliceRunAction,
} from '@/lib/types';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: ApiErrorBody['code'],
    public fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...init.headers },
    cache: 'no-store',
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = data as ApiErrorBody;
    throw new ApiError(err.error || `Request failed (${response.status})`, response.status, err.code, err.fieldErrors);
  }
  return data as T;
}

export const api = {
  listEnvironments: () => request<EnvironmentSummary[]>('/api/environments'),
  createEnvironment: (input: EnvironmentInput) =>
    request<EnvironmentSummary>('/api/environments', { method: 'POST', body: JSON.stringify(input) }),
  updateEnvironment: (id: string, input: EnvironmentInput) =>
    request<EnvironmentSummary>(`/api/environments/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  deleteEnvironment: (id: string) => request<void>(`/api/environments/${id}`, { method: 'DELETE' }),
  connect: (id: string, input: ConnectInput = {}) =>
    request<EnvironmentSummary>(`/api/environments/${id}/connect`, { method: 'POST', body: JSON.stringify(input) }),
  disconnect: (id: string) => request<EnvironmentSummary>(`/api/environments/${id}/connect`, { method: 'DELETE' }),
  startDeviceFlow: (id: string) => request<DeviceFlowStart>(`/api/environments/${id}/device/start`, { method: 'POST', body: '{}' }),
  pollDeviceFlow: (id: string, flowId: string) =>
    request<DevicePollResult>(`/api/environments/${id}/device/poll`, { method: 'POST', body: JSON.stringify({ flowId }) }),
  importFromCli: (payload: CliImportRequest) =>
    request<EnvironmentSummary[]>('/api/environments/import-cli', { method: 'POST', body: JSON.stringify(payload) }),
  listSliceRuns: () => request<SliceRun[]>('/api/slice-runs'),
  createSliceRun: (input: CreateSliceRunInput) => request<SliceRun>('/api/slice-runs', { method: 'POST', body: JSON.stringify(input) }),
  sliceRunAction: (id: string, action: SliceRunAction) =>
    request<SliceRun>(`/api/slice-runs/${id}/action`, { method: 'POST', body: JSON.stringify({ action }) }),
  deleteSliceRun: (id: string) => request<void>(`/api/slice-runs/${id}`, { method: 'DELETE' }),
  execute: (
    envId: string,
    payload: { categoryId: string; operationId: string; values: FormValues; rawBody?: unknown },
    signal?: AbortSignal,
  ) =>
    request<ExecuteResponse>(`/api/environments/${envId}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
};
