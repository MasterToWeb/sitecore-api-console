import { NextResponse } from 'next/server';
import { GRANT_DEFAULTS, type CliImportRequest, type GrantType } from '@/lib/types';
import { seedToken } from '@/lib/server/auth';
import { errorResponse, handleError, toSummary } from '@/lib/server/respond';
import { importEnvironments, type ImportedEnvironment } from '@/lib/server/store';

interface CliEndpoint {
  host?: unknown;
  authority?: unknown;
  clientId?: unknown;
  clientSecret?: unknown;
  accessToken?: unknown;
  refreshToken?: unknown;
  expiresIn?: unknown;
  lastUpdated?: unknown;
  useClientCredentials?: unknown;
  insecure?: unknown;
}

const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** Imports endpoints from a Sitecore CLI `.sitecore/user.json` file. */
export async function POST(request: Request) {
  try {
    const { userJson, endpoints: selected } = (await request.json()) as CliImportRequest;
    const endpoints = (userJson as { endpoints?: Record<string, CliEndpoint> } | null)?.endpoints;
    if (!endpoints || typeof endpoints !== 'object' || !Array.isArray(selected) || selected.length === 0) {
      return errorResponse({ error: 'No endpoints selected or the file is not a Sitecore CLI user.json.', code: 'BAD_REQUEST' }, 400);
    }

    const items: Array<ImportedEnvironment & { accessToken?: string; expiresAt: number }> = [];
    for (const key of selected) {
      const endpoint = endpoints[key];
      const host = str(endpoint?.host);
      const authority = str(endpoint?.authority);
      if (!endpoint || !host || !authority) {
        return errorResponse({ error: `Endpoint "${key}" is missing a host or authority.`, code: 'BAD_REQUEST' }, 400);
      }
      const grantType: GrantType = endpoint.useClientCredentials === true ? 'client_credentials' : 'device_code';
      let hostname = host;
      try {
        hostname = new URL(host).hostname;
      } catch {
        // Validation reports invalid URLs.
      }
      const lastUpdated = str(endpoint.lastUpdated) ? Date.parse(endpoint.lastUpdated as string) : NaN;
      const expiresIn = typeof endpoint.expiresIn === 'number' ? endpoint.expiresIn : 0;

      items.push({
        input: {
          name: key === 'default' ? hostname : `${key} (${hostname})`,
          color: 'sky',
          cmUrl: host,
          identityUrl: authority,
          grantType,
          clientId: str(endpoint.clientId) ?? GRANT_DEFAULTS[grantType].clientId,
          clientSecret: str(endpoint.clientSecret),
          scope: GRANT_DEFAULTS[grantType].scope,
          username: '',
          saveCredentials: true,
          allowInsecureTls: endpoint.insecure === true,
        },
        refreshToken: str(endpoint.refreshToken),
        accessToken: str(endpoint.accessToken),
        expiresAt: Number.isNaN(lastUpdated) ? 0 : lastUpdated + expiresIn * 1000,
      });
    }

    const created = await importEnvironments(items);
    created.forEach((env, i) => seedToken(env, items[i].accessToken, items[i].expiresAt, items[i].refreshToken));
    return NextResponse.json(created.map(toSummary), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
