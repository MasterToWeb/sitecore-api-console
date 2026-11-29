'use client';

import { useCallback } from 'react';
import { useEnvironments } from '@/components/providers/environment-provider';
import type { FormValues } from '@/lib/api-registry';
import type { EnvironmentSummary, ExecuteResponse } from '@/lib/types';
import { api, ApiError } from './api';

export interface ExecuteArgs {
  categoryId: string;
  operationId: string;
  values: FormValues;
  rawBody?: unknown;
  signal?: AbortSignal;
}

/** Executes an operation, prompting the user to sign in when the server reports AUTH_REQUIRED. */
export function useExecute() {
  const { requestConnection, markDisconnected, refresh } = useEnvironments();

  return useCallback(
    async (env: EnvironmentSummary, args: ExecuteArgs): Promise<ExecuteResponse | null> => {
      const run = () =>
        api.execute(env.id, { categoryId: args.categoryId, operationId: args.operationId, values: args.values, rawBody: args.rawBody }, args.signal);
      try {
        return await run();
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'AUTH_REQUIRED') throw err;
        markDisconnected(env.id);
        const ok = await requestConnection({ ...env, connection: { connected: false } }, err.message);
        if (!ok) return null;
        const result = await run();
        void refresh();
        return result;
      }
    },
    [markDisconnected, refresh, requestConnection],
  );
}
