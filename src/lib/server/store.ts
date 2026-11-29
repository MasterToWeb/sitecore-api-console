import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { ENVIRONMENT_COLORS, type EnvironmentInput, type GrantType } from '@/lib/types';
import { dataDir, decrypt, encrypt } from './crypto';

export interface StoredEnvironment {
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
  allowInsecureTls: boolean;
  passwordEnc?: string;
  clientSecretEnc?: string;
  refreshTokenEnc?: string;
  createdAt: string;
  updatedAt: string;
}

export class ValidationError extends Error {
  constructor(public fieldErrors: Record<string, string>) {
    super('Validation failed.');
  }
}

const filePath = () => path.join(dataDir(), 'environments.json');
let writeChain: Promise<unknown> = Promise.resolve();

async function readAll(): Promise<StoredEnvironment[]> {
  try {
    return JSON.parse(await fs.readFile(filePath(), 'utf8')) as StoredEnvironment[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

async function writeAll(envs: StoredEnvironment[]): Promise<void> {
  await fs.mkdir(dataDir(), { recursive: true });
  const tmp = `${filePath()}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(envs, null, 2), { mode: 0o600 });
  await fs.rename(tmp, filePath());
}

/** Serializes read-modify-write operations to avoid lost updates. */
function mutate<T>(fn: (envs: StoredEnvironment[]) => Promise<{ envs: StoredEnvironment[]; result: T }>): Promise<T> {
  const next = writeChain.then(async () => {
    const { envs, result } = await fn(await readAll());
    await writeAll(envs);
    return result;
  });
  writeChain = next.catch(() => undefined);
  return next;
}

function normalizeUrl(value: string | undefined, field: string, errors: Record<string, string>): string {
  const text = (value ?? '').trim().replace(/\/+$/, '');
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error();
    if (url.username || url.password) {
      errors[field] = 'URL must not contain credentials.';
    }
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    errors[field] = 'Enter a valid http(s) URL.';
    return text;
  }
}

function validate(input: EnvironmentInput) {
  const errors: Record<string, string> = {};
  const name = (input.name ?? '').trim();
  if (!name) errors.name = 'Name is required.';
  else if (name.length > 100) errors.name = 'Name must be 100 characters or fewer.';

  const cmUrl = normalizeUrl(input.cmUrl, 'cmUrl', errors);
  const identityUrl = normalizeUrl(input.identityUrl, 'identityUrl', errors);

  const grantType: GrantType =
    input.grantType === 'client_credentials' || input.grantType === 'password' ? input.grantType : 'device_code';
  const clientId = (input.clientId ?? '').trim();
  if (!clientId) errors.clientId = 'Client ID is required.';
  const scope = (input.scope ?? '').trim();
  const username = (input.username ?? '').trim();
  if (grantType === 'password' && input.saveCredentials && !username) {
    errors.username = 'Username is required when saving credentials.';
  }

  const color = ENVIRONMENT_COLORS.includes(input.color as (typeof ENVIRONMENT_COLORS)[number]) ? input.color! : 'slate';

  if (Object.keys(errors).length) throw new ValidationError(errors);
  return {
    name,
    color,
    cmUrl,
    identityUrl,
    grantType,
    clientId,
    scope,
    username,
    saveCredentials: Boolean(input.saveCredentials),
    allowInsecureTls: Boolean(input.allowInsecureTls),
  };
}

async function applySecrets(target: StoredEnvironment, input: EnvironmentInput): Promise<void> {
  if (!target.saveCredentials) {
    delete target.passwordEnc;
    delete target.clientSecretEnc;
    delete target.refreshTokenEnc;
    return;
  }
  if (target.grantType !== 'password') delete target.passwordEnc;
  else if (input.clearPassword) delete target.passwordEnc;
  else if (input.password) target.passwordEnc = await encrypt(input.password);

  if (input.clearClientSecret) delete target.clientSecretEnc;
  else if (input.clientSecret) target.clientSecretEnc = await encrypt(input.clientSecret);
}

export async function listEnvironments(): Promise<StoredEnvironment[]> {
  await writeChain;
  return readAll();
}

export async function getEnvironment(id: string): Promise<StoredEnvironment | undefined> {
  return (await listEnvironments()).find((e) => e.id === id);
}

export function createEnvironment(input: EnvironmentInput): Promise<StoredEnvironment> {
  const fields = validate(input);
  return mutate(async (envs) => {
    const now = new Date().toISOString();
    const env: StoredEnvironment = { id: randomUUID(), ...fields, createdAt: now, updatedAt: now };
    await applySecrets(env, input);
    return { envs: [...envs, env], result: env };
  });
}

export function updateEnvironment(id: string, input: EnvironmentInput): Promise<StoredEnvironment | undefined> {
  const fields = validate(input);
  return mutate(async (envs) => {
    const index = envs.findIndex((e) => e.id === id);
    if (index < 0) return { envs, result: undefined };
    const previous = envs[index];
    const env: StoredEnvironment = { ...previous, ...fields, updatedAt: new Date().toISOString() };
    // A refresh token is bound to the authority, client and grant it was issued for.
    if (previous.identityUrl !== env.identityUrl || previous.clientId !== env.clientId || previous.grantType !== env.grantType) {
      delete env.refreshTokenEnc;
    }
    await applySecrets(env, input);
    const next = [...envs];
    next[index] = env;
    return { envs: next, result: env };
  });
}

export function deleteEnvironment(id: string): Promise<boolean> {
  return mutate(async (envs) => {
    const next = envs.filter((e) => e.id !== id);
    return { envs: next, result: next.length !== envs.length };
  });
}

export async function readSecrets(env: StoredEnvironment): Promise<{ password?: string; clientSecret?: string; refreshToken?: string }> {
  return {
    password: env.passwordEnc ? await decrypt(env.passwordEnc) : undefined,
    clientSecret: env.clientSecretEnc ? await decrypt(env.clientSecretEnc) : undefined,
    refreshToken: env.refreshTokenEnc ? await decrypt(env.refreshTokenEnc) : undefined,
  };
}

/** Persists (or clears) the refresh token without touching updatedAt, so cached tokens stay valid. */
export function setRefreshToken(id: string, refreshToken: string | undefined): Promise<void> {
  return mutate(async (envs) => {
    const env = envs.find((e) => e.id === id);
    if (env) {
      if (refreshToken && env.saveCredentials) env.refreshTokenEnc = await encrypt(refreshToken);
      else delete env.refreshTokenEnc;
    }
    return { envs, result: undefined };
  });
}

export interface ImportedEnvironment {
  input: EnvironmentInput;
  refreshToken?: string;
}

export function importEnvironments(items: ImportedEnvironment[]): Promise<StoredEnvironment[]> {
  const prepared = items.map((item) => ({ item, fields: validate(item.input) }));
  return mutate(async (envs) => {
    const now = new Date().toISOString();
    const created: StoredEnvironment[] = [];
    for (const { item, fields } of prepared) {
      const env: StoredEnvironment = { id: randomUUID(), ...fields, createdAt: now, updatedAt: now };
      await applySecrets(env, item.input);
      if (item.refreshToken && env.saveCredentials) env.refreshTokenEnc = await encrypt(item.refreshToken);
      created.push(env);
    }
    return { envs: [...envs, ...created], result: created };
  });
}
