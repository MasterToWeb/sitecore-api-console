'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '@/lib/client/api';
import type { CreateSliceRunInput, EnvironmentSummary, SliceRun, SliceRunAction } from '@/lib/types';
import { useConfirm } from './confirm-provider';
import { useEnvironments } from './environment-provider';
import { useToast } from './toast-provider';

const ACTIVE_POLL_MS = 3000;
const IDLE_POLL_MS = 15000;

export const isRunActive = (run: SliceRun) => run.status === 'running' || run.status === 'paused';

interface SliceRunContextValue {
  runs: SliceRun[];
  createRun: (env: EnvironmentSummary, input: Omit<CreateSliceRunInput, 'envId'>) => Promise<SliceRun | null>;
  runAction: (run: SliceRun, action: SliceRunAction) => Promise<void>;
  removeRun: (run: SliceRun) => Promise<void>;
}

const SliceRunContext = createContext<SliceRunContextValue | null>(null);

export function SliceRunProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { requestConnection, markDisconnected } = useEnvironments();
  const [runs, setRuns] = useState<SliceRun[]>([]);
  const previous = useRef(new Map<string, SliceRun['status']>());

  const upsert = useCallback((run: SliceRun) => {
    setRuns((list) => (list.some((r) => r.id === run.id) ? list.map((r) => (r.id === run.id ? run : r)) : [run, ...list]));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await api.listSliceRuns();
      for (const run of next) {
        const before = previous.current.get(run.id);
        if (before && before !== run.status && !isRunActive(run)) {
          toast({
            tone: run.status === 'completed' ? (run.message ? 'warning' : 'success') : run.status === 'canceled' ? 'info' : 'error',
            title: `${run.label} (sliced): ${run.status}`,
            description: run.message ?? run.envName,
          });
        }
        previous.current.set(run.id, run.status);
      }
      setRuns(next);
    } catch {
      // Transient; the next poll retries.
    }
  }, [toast]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const loop = async () => {
      if (!document.hidden) await refresh();
      if (cancelled) return;
      const active = [...previous.current.values()].some((s) => s === 'running' || s === 'paused');
      timer = setTimeout(loop, active ? ACTIVE_POLL_MS : IDLE_POLL_MS);
    };
    void loop();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  const createRun = useCallback<SliceRunContextValue['createRun']>(
    async (env, input) => {
      const create = () => api.createSliceRun({ ...input, envId: env.id });
      let run: SliceRun;
      try {
        run = await create();
      } catch (err) {
        if (!(err instanceof ApiError) || err.code !== 'AUTH_REQUIRED') throw err;
        markDisconnected(env.id);
        if (!(await requestConnection({ ...env, connection: { connected: false } }, err.message))) return null;
        run = await create();
      }
      previous.current.set(run.id, run.status);
      upsert(run);
      return run;
    },
    [markDisconnected, requestConnection, upsert],
  );

  const runAction = useCallback<SliceRunContextValue['runAction']>(
    async (run, action) => {
      if (action === 'cancel') {
        const ok = await confirm({
          title: 'Cancel this sliced run?',
          message: 'No further slices will start, and the Sitecore task for the current slice is asked to stop after its in-progress batch. Data already purged stays purged.',
          confirmLabel: 'Cancel run',
          cancelLabel: 'Keep running',
          tone: 'danger',
        });
        if (!ok) return;
      }
      try {
        const updated = await api.sliceRunAction(run.id, action);
        previous.current.set(updated.id, updated.status);
        upsert(updated);
        if (action === 'resume' && updated.status === 'running') toast({ tone: 'info', title: 'Run resumed' });
      } catch (err) {
        toast({ tone: 'error', title: `Could not ${action} the run`, description: err instanceof Error ? err.message : undefined });
      }
    },
    [confirm, toast, upsert],
  );

  const removeRun = useCallback<SliceRunContextValue['removeRun']>(
    async (run) => {
      try {
        await api.deleteSliceRun(run.id);
        previous.current.delete(run.id);
        setRuns((list) => list.filter((r) => r.id !== run.id));
      } catch (err) {
        toast({ tone: 'error', title: 'Could not remove the run', description: err instanceof Error ? err.message : undefined });
      }
    },
    [toast],
  );

  return <SliceRunContext.Provider value={{ runs, createRun, runAction, removeRun }}>{children}</SliceRunContext.Provider>;
}

export function useSliceRuns(): SliceRunContextValue {
  const ctx = useContext(SliceRunContext);
  if (!ctx) throw new Error('useSliceRuns must be used within SliceRunProvider');
  return ctx;
}
