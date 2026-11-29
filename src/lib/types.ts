import type { FormValues, TaskProgress } from '@/lib/api-registry/types';

export type GrantType = 'device_code' | 'password' | 'client_credentials';

/** Defaults per grant type. `Device` is the built-in client used by the Sitecore CLI interactive login. */
export const GRANT_DEFAULTS: Record<GrantType, { clientId: string; scope: string }> = {
  device_code: { clientId: 'Device', scope: '' },
  password: { clientId: 'postman-api', scope: 'openid sitecore.profile sitecore.profile.api' },
  client_credentials: { clientId: '', scope: 'sitecore.profile.api' },
};

/** Environment as exposed to the browser. Secrets are never included. */
export interface EnvironmentSummary {
  id: string;
  name: string;
  color: string;
  cmUrl: string;
  identityUrl: string;
  grantType: GrantType;
  clientId: string;
  scope: string;
  username: string;
  saveCredentials: boolean;
  hasPassword: boolean;
  hasClientSecret: boolean;
  hasRefreshToken: boolean;
  allowInsecureTls: boolean;
  createdAt: string;
  updatedAt: string;
  connection: ConnectionStatus;
}

export interface ConnectionStatus {
  connected: boolean;
  expiresAt?: string;
}

/** Payload for create/update. Empty secret fields on update keep the existing value. */
export interface EnvironmentInput {
  name: string;
  color?: string;
  cmUrl: string;
  identityUrl: string;
  grantType: GrantType;
  clientId: string;
  clientSecret?: string;
  scope: string;
  username?: string;
  password?: string;
  saveCredentials: boolean;
  allowInsecureTls: boolean;
  clearPassword?: boolean;
  clearClientSecret?: boolean;
}

export interface ConnectInput {
  username?: string;
  password?: string;
  clientSecret?: string;
}

export interface DeviceFlowStart {
  flowId: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete?: string;
  expiresIn: number;
  interval: number;
}

export type DevicePollResult =
  | { status: 'pending'; interval: number }
  | { status: 'complete'; environment: EnvironmentSummary }
  | { status: 'expired' | 'denied'; message: string };

export interface CliImportRequest {
  userJson: unknown;
  endpoints: string[];
}

export interface ExecuteResponse {
  ok: boolean;
  status: number;
  statusText: string;
  durationMs: number;
  method: string;
  url: string;
  body: unknown;
  contentType?: string;
}

export interface ApiErrorBody {
  error: string;
  code?: 'AUTH_REQUIRED' | 'VALIDATION' | 'NOT_FOUND' | 'UPSTREAM' | 'BAD_REQUEST';
  fieldErrors?: Record<string, string>;
}

export const ENVIRONMENT_COLORS = ['slate', 'red', 'amber', 'emerald', 'sky', 'violet', 'pink'] as const;

// ---------- Sliced runs ----------

export interface SliceRunSettings {
  slices: number;
  rangeStart: number;
  rangeEnd: number;
  pauseSeconds: number;
  retries: number;
  reduceBatchOnRetry: boolean;
  onFailure: 'stop' | 'skip';
}

export type SliceStatus = 'waiting' | 'running' | 'completed' | 'failed' | 'canceled';

export interface SliceState {
  index: number;
  start: number;
  end: number;
  status: SliceStatus;
  attempts: number;
  batchSize?: number;
  taskId?: string;
  progress?: TaskProgress;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
}

export type SliceRunStatus = 'running' | 'paused' | 'completed' | 'failed' | 'canceled';

export interface SliceRun {
  id: string;
  envId: string;
  envName: string;
  categoryId: string;
  operationId: string;
  label: string;
  values: FormValues;
  settings: SliceRunSettings;
  status: SliceRunStatus;
  message?: string;
  currentIndex: number;
  /** Epoch ms before which the next slice must not start (pause between slices). */
  nextActionAt?: number;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  slices: SliceState[];
}

export interface CreateSliceRunInput {
  envId: string;
  categoryId: string;
  operationId: string;
  values: FormValues;
  settings: SliceRunSettings;
}

export type SliceRunAction = 'pause' | 'resume' | 'cancel';
