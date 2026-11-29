import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

const ALGORITHM = 'aes-256-gcm';
const PREFIX = 'enc:v1:';
let cachedKey: Buffer | null = null;

export function dataDir(): string {
  return process.env.SITECORE_APIS_DATA_DIR || path.join(process.cwd(), 'data');
}

async function loadKey(): Promise<Buffer> {
  if (cachedKey) return cachedKey;

  const fromEnv = process.env.SITECORE_APIS_SECRET_KEY;
  if (fromEnv) {
    const key = Buffer.from(fromEnv, 'base64');
    if (key.length !== 32) throw new Error('SITECORE_APIS_SECRET_KEY must be a base64-encoded 32-byte key.');
    cachedKey = key;
    return key;
  }

  const keyPath = path.join(dataDir(), 'secret.key');
  try {
    cachedKey = Buffer.from((await fs.readFile(keyPath, 'utf8')).trim(), 'base64');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    await fs.mkdir(dataDir(), { recursive: true });
    const key = randomBytes(32);
    await fs.writeFile(keyPath, key.toString('base64'), { mode: 0o600, flag: 'wx' });
    cachedKey = key;
  }
  return cachedKey;
}

export async function encrypt(plain: string): Promise<string> {
  const key = await loadKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, data]).toString('base64');
}

export async function decrypt(payload: string): Promise<string> {
  if (!payload.startsWith(PREFIX)) throw new Error('Unsupported secret format.');
  const key = await loadKey();
  const raw = Buffer.from(payload.slice(PREFIX.length), 'base64');
  const decipher = createDecipheriv(ALGORITHM, key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
