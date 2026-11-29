import { Agent, fetch as undiciFetch, type RequestInit, type Response } from 'undici';

// Undici's default 5-minute header/body timeouts are disabled; each call sets its own AbortSignal timeout instead.
const secureAgent = new Agent({ headersTimeout: 0, bodyTimeout: 0 });
const insecureAgent = new Agent({ headersTimeout: 0, bodyTimeout: 0, connect: { rejectUnauthorized: false } });

export interface OutboundOptions {
  allowInsecureTls: boolean;
  timeoutMs?: number;
}

/** Outbound HTTP call to a Sitecore instance. Redirects are not followed to avoid leaking the bearer token. */
export function outboundFetch(url: string, init: RequestInit, options: OutboundOptions): Promise<Response> {
  return undiciFetch(url, {
    ...init,
    redirect: 'manual',
    dispatcher: options.allowInsecureTls ? insecureAgent : secureAgent,
    signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
  });
}

export function describeFetchError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError') return 'The request timed out.';
    const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause;
    if (cause?.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || cause?.code === 'SELF_SIGNED_CERT_IN_CHAIN' || cause?.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
      return `TLS certificate could not be verified (${cause.code}). Enable "Allow untrusted certificates" for local development instances.`;
    }
    if (cause?.code === 'ENOTFOUND') return 'Host could not be resolved.';
    if (cause?.code === 'ECONNREFUSED') return 'Connection refused.';
    return cause?.message ? `${err.message}: ${cause.message}` : err.message;
  }
  return 'Unknown network error.';
}
