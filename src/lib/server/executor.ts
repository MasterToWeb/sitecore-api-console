import { buildRequest, buildUrl, getOperation, type FormValues } from '@/lib/api-registry';
import type { ExecuteResponse } from '@/lib/types';
import { AuthFailedError, AuthRequiredError, getAccessToken } from './auth';
import { describeFetchError, outboundFetch } from './http';
import { ValidationError, type StoredEnvironment } from './store';

export class NotFoundError extends Error {}
export class UpstreamError extends Error {}

export interface ExecuteInput {
  categoryId: string;
  operationId: string;
  values: FormValues;
  rawBody?: unknown;
}

const MAX_RESPONSE_CHARS = 2_000_000;

export async function executeOperation(env: StoredEnvironment, input: ExecuteInput): Promise<ExecuteResponse> {
  const operation = getOperation(input.categoryId, input.operationId);
  if (!operation) throw new NotFoundError('Unknown operation.');

  const { request, errors } = buildRequest(operation, input.values ?? {});
  const useRawBody = input.rawBody !== undefined && operation.allowRawBody;
  if (useRawBody) {
    // Body fields are replaced by the raw body, so only path/query field errors apply.
    for (const field of operation.fields) if ((field.location ?? 'body') === 'body') delete errors[field.name];
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);

  let body = request.body;
  if (useRawBody) {
    if (typeof input.rawBody !== 'object' || input.rawBody === null || Array.isArray(input.rawBody)) {
      throw new ValidationError({ rawBody: 'Request body must be a JSON object.' });
    }
    body = input.rawBody as Record<string, unknown>;
  }

  const url = buildUrl(env.cmUrl, request);
  const started = Date.now();

  const send = async (token: string) =>
    outboundFetch(
      url,
      {
        method: request.method,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      { allowInsecureTls: env.allowInsecureTls, timeoutMs: operation.timeoutMs ?? 120_000 },
    );

  let response;
  try {
    response = await send(await getAccessToken(env));
    if (response.status === 401) {
      // Token may have been revoked or expired early; retry once with a fresh one when possible.
      await response.body?.cancel();
      response = await send(await getAccessToken(env, true));
    }
  } catch (err) {
    if (err instanceof AuthRequiredError || err instanceof AuthFailedError) throw err;
    throw new UpstreamError(`Request to Sitecore failed: ${describeFetchError(err)}`);
  }

  const contentType = response.headers.get('content-type') ?? undefined;
  let text = await response.text();
  const maxChars = operation.maxResponseChars ?? MAX_RESPONSE_CHARS;
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}\n… (truncated)`;

  let parsed: unknown = text;
  if (text && (contentType?.includes('json') || /^[\s]*[[{]/.test(text))) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // Keep as text.
    }
  }

  const redirectNote =
    response.status >= 300 && response.status < 400
      ? `Sitecore redirected to ${response.headers.get('location') ?? 'another location'}. This usually means the request was not authenticated.`
      : undefined;

  return {
    ok: response.ok,
    status: response.status,
    statusText: redirectNote ?? response.statusText,
    durationMs: Date.now() - started,
    method: request.method,
    url,
    body: parsed === '' ? null : parsed,
    contentType,
  };
}
