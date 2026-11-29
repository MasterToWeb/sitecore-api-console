import { randomUUID } from 'node:crypto';
import type { ConnectInput, ConnectionStatus, DeviceFlowStart } from '@/lib/types';
import { describeFetchError, outboundFetch } from './http';
import { readSecrets, setRefreshToken, type StoredEnvironment } from './store';

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  /** Fingerprint of the settings used, so edits invalidate the token. */
  fingerprint: string;
}

interface MemoryRefreshToken {
  refreshToken: string;
  fingerprint: string;
}

interface PendingDeviceFlow {
  envId: string;
  fingerprint: string;
  deviceCode: string;
  intervalMs: number;
  nextPollAt: number;
  expiresAt: number;
}

const globalStore = globalThis as unknown as {
  __sitecoreTokens?: Map<string, CachedToken>;
  __sitecoreRefreshTokens?: Map<string, MemoryRefreshToken>;
  __sitecoreDeviceFlows?: Map<string, PendingDeviceFlow>;
};
const tokens = (globalStore.__sitecoreTokens ??= new Map<string, CachedToken>());
const refreshTokens = (globalStore.__sitecoreRefreshTokens ??= new Map<string, MemoryRefreshToken>());
const deviceFlows = (globalStore.__sitecoreDeviceFlows ??= new Map<string, PendingDeviceFlow>());

const EXPIRY_SKEW_MS = 60_000;
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

export class AuthRequiredError extends Error {}
export class AuthFailedError extends Error {}

function fingerprint(env: StoredEnvironment): string {
  return [env.identityUrl, env.grantType, env.clientId, env.scope, env.username, env.updatedAt].join('|');
}

function getValidToken(env: StoredEnvironment): CachedToken | undefined {
  const token = tokens.get(env.id);
  if (!token) return undefined;
  if (token.fingerprint !== fingerprint(env) || token.expiresAt - EXPIRY_SKEW_MS <= Date.now()) {
    tokens.delete(env.id);
    return undefined;
  }
  return token;
}

function memoryRefreshToken(env: StoredEnvironment): string | undefined {
  const entry = refreshTokens.get(env.id);
  if (entry && entry.fingerprint !== fingerprint(env)) {
    refreshTokens.delete(env.id);
    return undefined;
  }
  return entry?.refreshToken;
}

export function connectionStatus(env: StoredEnvironment): ConnectionStatus {
  const token = getValidToken(env);
  return token ? { connected: true, expiresAt: new Date(token.expiresAt).toISOString() } : { connected: false };
}

/** Drops in-memory tokens (e.g. after settings change). */
export function disconnect(envId: string): void {
  tokens.delete(envId);
  refreshTokens.delete(envId);
}

/** Signs out completely, including any persisted refresh token. */
export async function signOut(env: StoredEnvironment): Promise<void> {
  disconnect(env.id);
  if (env.refreshTokenEnc) await setRefreshToken(env.id, undefined);
}

export function hasRefreshToken(env: StoredEnvironment): boolean {
  return Boolean(memoryRefreshToken(env) || env.refreshTokenEnc);
}

export function canAutoConnect(env: StoredEnvironment): boolean {
  if (hasRefreshToken(env)) return true;
  if (!env.saveCredentials) return false;
  if (env.grantType === 'password') return Boolean(env.username && env.passwordEnc);
  if (env.grantType === 'client_credentials') return Boolean(env.clientSecretEnc);
  return false;
}

/** Seeds the cache with tokens obtained elsewhere (e.g. imported from the Sitecore CLI). */
export function seedToken(env: StoredEnvironment, accessToken: string | undefined, expiresAt: number, refreshToken?: string): void {
  if (accessToken && expiresAt - EXPIRY_SKEW_MS > Date.now()) {
    tokens.set(env.id, { accessToken, expiresAt, fingerprint: fingerprint(env) });
  }
  if (refreshToken) refreshTokens.set(env.id, { refreshToken, fingerprint: fingerprint(env) });
}

async function postForm(env: StoredEnvironment, endpoint: string, form: URLSearchParams) {
  let response;
  try {
    response = await outboundFetch(
      `${env.identityUrl}${endpoint}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
      },
      { allowInsecureTls: env.allowInsecureTls, timeoutMs: 30_000 },
    );
  } catch (err) {
    throw new AuthFailedError(`Could not reach Identity Server: ${describeFetchError(err)}`);
  }
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON responses are reported by the caller.
  }
  return { response, json };
}

function errorReason(response: { status: number; statusText: string }, json: Record<string, unknown>): string {
  return String(json.error_description || json.error || `${response.status} ${response.statusText}`);
}

async function storeTokenResponse(env: StoredEnvironment, json: Record<string, unknown>): Promise<void> {
  const expiresIn = typeof json.expires_in === 'number' ? json.expires_in : 3600;
  tokens.set(env.id, {
    accessToken: json.access_token as string,
    expiresAt: Date.now() + expiresIn * 1000,
    fingerprint: fingerprint(env),
  });
  if (typeof json.refresh_token === 'string') {
    refreshTokens.set(env.id, { refreshToken: json.refresh_token, fingerprint: fingerprint(env) });
    if (env.saveCredentials) await setRefreshToken(env.id, json.refresh_token);
  }
}

/** Exchanges a refresh token for a new access token. Returns false if no usable refresh token exists. */
async function tryRefresh(env: StoredEnvironment): Promise<boolean> {
  const secrets = await readSecrets(env);
  const refreshToken = memoryRefreshToken(env) ?? secrets.refreshToken;
  if (!refreshToken) return false;

  const form = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: env.clientId });
  if (secrets.clientSecret) form.set('client_secret', secrets.clientSecret);
  const { response, json } = await postForm(env, '/connect/token', form);

  if (!response.ok || typeof json.access_token !== 'string') {
    refreshTokens.delete(env.id);
    if (env.refreshTokenEnc) await setRefreshToken(env.id, undefined);
    return false;
  }
  await storeTokenResponse(env, json);
  return true;
}

/** Requests a new token from Sitecore Identity Server. Explicit credentials override stored ones. */
export async function connect(env: StoredEnvironment, input: ConnectInput = {}): Promise<ConnectionStatus> {
  const explicit = Boolean(input.password || input.clientSecret);
  if (!explicit && (await tryRefresh(env))) return connectionStatus(env);

  if (env.grantType === 'device_code') {
    throw new AuthRequiredError('Your session has expired. Sign in with the browser to continue.');
  }

  const stored = await readSecrets(env);
  const username = input.username?.trim() || env.username;
  const password = input.password || stored.password;
  const clientSecret = input.clientSecret || stored.clientSecret;

  const form = new URLSearchParams({ grant_type: env.grantType, client_id: env.clientId });
  if (env.scope) form.set('scope', env.scope);
  if (clientSecret) form.set('client_secret', clientSecret);
  if (env.grantType === 'password') {
    if (!username || !password) throw new AuthRequiredError('Username and password are required.');
    form.set('username', username);
    form.set('password', password);
  } else if (!clientSecret) {
    throw new AuthRequiredError('Client secret is required.');
  }

  const { response, json } = await postForm(env, '/connect/token', form);
  if (!response.ok || typeof json.access_token !== 'string') {
    throw new AuthFailedError(`Authentication failed: ${errorReason(response, json)}`);
  }
  await storeTokenResponse(env, json);
  return connectionStatus(env);
}

/** Returns a valid access token, refreshing or re-authenticating with stored credentials when possible. */
export async function getAccessToken(env: StoredEnvironment, forceRefresh = false): Promise<string> {
  if (forceRefresh) tokens.delete(env.id);
  const cached = getValidToken(env);
  if (cached) return cached.accessToken;
  if (!canAutoConnect(env)) throw new AuthRequiredError('Not connected to this environment. Please sign in.');
  await connect(env);
  return getValidToken(env)!.accessToken;
}

// ---------- Device authorization flow (same as `dotnet sitecore login`) ----------

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function startDeviceFlow(env: StoredEnvironment): Promise<DeviceFlowStart> {
  const { clientSecret } = await readSecrets(env);
  const request = (scope: string) => {
    const form = new URLSearchParams({ client_id: env.clientId });
    if (scope) form.set('scope', scope);
    if (clientSecret) form.set('client_secret', clientSecret);
    return postForm(env, '/connect/deviceauthorization', form);
  };

  let { response, json } = await request(env.scope);
  // Without a scope, Identity Server grants all scopes allowed for the client (what the Sitecore CLI relies on).
  if (json.error === 'invalid_scope' && env.scope) ({ response, json } = await request(''));

  if (!response.ok || typeof json.device_code !== 'string' || typeof json.user_code !== 'string' || !isHttpUrl(json.verification_uri)) {
    throw new AuthFailedError(`Could not start browser sign-in: ${errorReason(response, json)}`);
  }

  const expiresIn = typeof json.expires_in === 'number' ? json.expires_in : 300;
  const interval = typeof json.interval === 'number' ? json.interval : 5;
  const flowId = randomUUID();

  for (const [id, flow] of deviceFlows) {
    if (flow.expiresAt < Date.now() || flow.envId === env.id) deviceFlows.delete(id);
  }
  deviceFlows.set(flowId, {
    envId: env.id,
    fingerprint: fingerprint(env),
    deviceCode: json.device_code,
    intervalMs: interval * 1000,
    nextPollAt: Date.now() + interval * 1000,
    expiresAt: Date.now() + expiresIn * 1000,
  });

  return {
    flowId,
    userCode: json.user_code,
    verificationUri: json.verification_uri,
    verificationUriComplete: isHttpUrl(json.verification_uri_complete) ? json.verification_uri_complete : undefined,
    expiresIn,
    interval,
  };
}

export type DevicePollStatus =
  | { status: 'pending'; interval: number }
  | { status: 'complete' }
  | { status: 'expired' | 'denied'; message: string };

export async function pollDeviceFlow(env: StoredEnvironment, flowId: string): Promise<DevicePollStatus> {
  const flow = deviceFlows.get(flowId);
  if (!flow || flow.envId !== env.id || flow.fingerprint !== fingerprint(env)) {
    return { status: 'expired', message: 'This sign-in request is no longer valid. Start again.' };
  }
  if (flow.expiresAt <= Date.now()) {
    deviceFlows.delete(flowId);
    return { status: 'expired', message: 'The sign-in code expired before it was confirmed.' };
  }
  // Enforce the server-requested interval regardless of how often the browser polls.
  if (Date.now() < flow.nextPollAt) return { status: 'pending', interval: flow.intervalMs / 1000 };

  const { clientSecret } = await readSecrets(env);
  const form = new URLSearchParams({ grant_type: DEVICE_GRANT, device_code: flow.deviceCode, client_id: env.clientId });
  if (clientSecret) form.set('client_secret', clientSecret);
  const { response, json } = await postForm(env, '/connect/token', form);

  if (response.ok && typeof json.access_token === 'string') {
    deviceFlows.delete(flowId);
    await storeTokenResponse(env, json);
    return { status: 'complete' };
  }

  switch (json.error) {
    case 'authorization_pending':
      flow.nextPollAt = Date.now() + flow.intervalMs;
      return { status: 'pending', interval: flow.intervalMs / 1000 };
    case 'slow_down':
      flow.intervalMs += 5000;
      flow.nextPollAt = Date.now() + flow.intervalMs;
      return { status: 'pending', interval: flow.intervalMs / 1000 };
    case 'access_denied':
      deviceFlows.delete(flowId);
      return { status: 'denied', message: 'Sign-in was denied.' };
    case 'expired_token':
      deviceFlows.delete(flowId);
      return { status: 'expired', message: 'The sign-in code expired before it was confirmed.' };
    default:
      deviceFlows.delete(flowId);
      throw new AuthFailedError(`Browser sign-in failed: ${errorReason(response, json)}`);
  }
}
