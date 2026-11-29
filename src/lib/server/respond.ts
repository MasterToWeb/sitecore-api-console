import { NextResponse } from 'next/server';
import type { ApiErrorBody, EnvironmentSummary } from '@/lib/types';
import { AuthFailedError, AuthRequiredError, connectionStatus, hasRefreshToken } from './auth';
import { NotFoundError, UpstreamError } from './executor';
import { ValidationError, type StoredEnvironment } from './store';

export function toSummary(env: StoredEnvironment): EnvironmentSummary {
  return {
    id: env.id,
    name: env.name,
    color: env.color,
    cmUrl: env.cmUrl,
    identityUrl: env.identityUrl,
    grantType: env.grantType,
    clientId: env.clientId,
    scope: env.scope,
    username: env.username,
    saveCredentials: env.saveCredentials,
    hasPassword: Boolean(env.passwordEnc),
    hasClientSecret: Boolean(env.clientSecretEnc),
    hasRefreshToken: hasRefreshToken(env),
    allowInsecureTls: env.allowInsecureTls,
    createdAt: env.createdAt,
    updatedAt: env.updatedAt,
    connection: connectionStatus(env),
  };
}

export function errorResponse(body: ApiErrorBody, status: number) {
  return NextResponse.json(body, { status });
}

export function handleError(err: unknown) {
  if (err instanceof ValidationError) {
    return errorResponse({ error: 'Please correct the highlighted fields.', code: 'VALIDATION', fieldErrors: err.fieldErrors }, 400);
  }
  if (err instanceof AuthRequiredError) return errorResponse({ error: err.message, code: 'AUTH_REQUIRED' }, 401);
  if (err instanceof AuthFailedError) return errorResponse({ error: err.message, code: 'AUTH_REQUIRED' }, 401);
  if (err instanceof NotFoundError) return errorResponse({ error: err.message, code: 'NOT_FOUND' }, 404);
  if (err instanceof UpstreamError) return errorResponse({ error: err.message, code: 'UPSTREAM' }, 502);
  if (err instanceof SyntaxError) return errorResponse({ error: 'Invalid JSON payload.', code: 'BAD_REQUEST' }, 400);
  console.error(err);
  return errorResponse({ error: 'Unexpected server error.' }, 500);
}

export const notFound = () => errorResponse({ error: 'Environment not found.', code: 'NOT_FOUND' }, 404);
