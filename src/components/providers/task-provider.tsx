'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { getCategory, type TaskProgress } from '@/lib/api-registry';
import { api, ApiError } from '@/lib/client/api';
import { useExecute } from '@/lib/client/use-execute';
import { useConfirm } from './confirm-provider';
import { useEnvironments } from './environment-provider';
import { useToast } from './toast-provider';

const STORAGE_KEY = 'sitecore-apis:tasks';
const FINAL_STATES = new Set(['completed', 'failed', 'expired', 'canceled']);

export interface TrackedTask {
  taskId: string;
  envId: string;
  envName: string;
  categoryId: string;
  operationId: string;
  label: string;
  createdAt: string;
  progress?: TaskProgress;
  lastCheckedAt?: string;
  error?: string;
  /** Polling paused until the user signs in again. */
  paused?: boolean;
  cancelRequested?: boolean;
}

export const isTaskActive = (task: TrackedTask) => !task.progress || !FINAL_STATES.has(task.progress.state);

interface TaskContextValue {
  tasks: TrackedTask[];
  trackTask: (task: Omit<TrackedTask, 'createdAt'>) => void;
  refreshTask: (taskId: string) => Promise<void>;
  cancelTask: (taskId: string) => Promise<void>;
  removeTask: (taskId: string) => void;
  clearFinished: () => void;
}

const TaskContext = createContext<TaskContextValue | null>(null);

export function TaskProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const confirm = useConfirm();
  const execute = useExecute();
  const { environments, getEnvironment, isConnected } = useEnvironments();
  const [tasks, setTasks] = useState<TrackedTask[]>([]);
  const [loaded, setLoaded] = useState(false);
  const tasksRef = useRef(tasks);
  const polling = useRef(false);
  tasksRef.current = tasks;

  useEffect(() => {
    try {
      setTasks(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
    } catch {
      setTasks([]);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }, [tasks, loaded]);

  const patch = useCallback((taskId: string, update: Partial<TrackedTask>) => {
    setTasks((list) => list.map((t) => (t.taskId === taskId ? { ...t, ...update } : t)));
  }, []);

  const applyProgress = useCallback(
    (task: TrackedTask, body: unknown) => {
      const monitor = getCategory(task.categoryId)?.taskMonitor;
      if (!monitor) return;
      const progress = monitor.parseProgress(body);
      const wasActive = isTaskActive(task);
      patch(task.taskId, { progress, lastCheckedAt: new Date().toISOString(), error: undefined, paused: false });
      if (wasActive && FINAL_STATES.has(progress.state)) {
        toast({
          tone: progress.state === 'completed' ? 'success' : progress.state === 'canceled' ? 'info' : 'error',
          title: `${task.label}: ${progress.statusLabel}`,
          description: `${task.envName} · ${task.taskId}`,
        });
      }
    },
    [patch, toast],
  );

  /** Background poll: never prompts for credentials. */
  const poll = useCallback(
    async (task: TrackedTask) => {
      const monitor = getCategory(task.categoryId)?.taskMonitor;
      if (!monitor) return;
      try {
        const res = await api.execute(task.envId, {
          categoryId: task.categoryId,
          operationId: monitor.progressOperationId,
          values: { [monitor.taskIdField]: task.taskId },
        });
        if (res.ok) applyProgress(task, res.body);
        else patch(task.taskId, { error: `${res.status} ${res.statusText}`, lastCheckedAt: new Date().toISOString() });
      } catch (err) {
        if (err instanceof ApiError && err.code === 'AUTH_REQUIRED') {
          patch(task.taskId, { paused: true, error: 'Sign in to the environment to resume monitoring.' });
        } else if (err instanceof ApiError && err.status === 404) {
          patch(task.taskId, { paused: true, error: 'Environment no longer exists.' });
        } else {
          patch(task.taskId, { error: err instanceof Error ? err.message : 'Progress check failed.' });
        }
      }
    },
    [applyProgress, patch],
  );

  useEffect(() => {
    if (!loaded) return;
    const timer = setInterval(async () => {
      if (polling.current || document.hidden) return;
      polling.current = true;
      try {
        const active = tasksRef.current.filter((t) => isTaskActive(t) && !t.paused);
        await Promise.all(active.map(poll));
      } finally {
        polling.current = false;
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [loaded, poll]);

  // Resume paused tasks once their environment is connected again.
  useEffect(() => {
    setTasks((list) => {
      let changed = false;
      const next = list.map((t) => {
        if (t.paused && isConnected(getEnvironment(t.envId))) {
          changed = true;
          return { ...t, paused: false, error: undefined };
        }
        return t;
      });
      return changed ? next : list;
    });
  }, [environments, getEnvironment, isConnected]);

  const trackTask = useCallback((task: Omit<TrackedTask, 'createdAt'>) => {
    setTasks((list) => [{ ...task, createdAt: new Date().toISOString() }, ...list.filter((t) => t.taskId !== task.taskId)]);
    void poll({ ...task, createdAt: new Date().toISOString() });
  }, [poll]);

  const refreshTask = useCallback(
    async (taskId: string) => {
      const task = tasksRef.current.find((t) => t.taskId === taskId);
      const env = task && getEnvironment(task.envId);
      const monitor = task && getCategory(task.categoryId)?.taskMonitor;
      if (!task || !env || !monitor) return;
      try {
        const res = await execute(env, {
          categoryId: task.categoryId,
          operationId: monitor.progressOperationId,
          values: { [monitor.taskIdField]: task.taskId },
        });
        if (!res) return;
        if (res.ok) applyProgress(task, res.body);
        else patch(taskId, { error: `${res.status} ${res.statusText}` });
      } catch (err) {
        patch(taskId, { error: err instanceof Error ? err.message : 'Progress check failed.' });
      }
    },
    [applyProgress, execute, getEnvironment, patch],
  );

  const cancelTask = useCallback(
    async (taskId: string) => {
      const task = tasksRef.current.find((t) => t.taskId === taskId);
      const env = task && getEnvironment(task.envId);
      const category = task && getCategory(task.categoryId);
      const monitor = category?.taskMonitor;
      if (!task || !env || !monitor?.cancelOperationId) return;
      const spec = category.operations.find((o) => o.id === monitor.cancelOperationId)?.confirmation;
      const ok = await confirm({
        title: spec?.title ?? 'Cancel this task?',
        message: spec?.message ?? 'The task will be asked to stop.',
        confirmLabel: spec?.confirmLabel ?? 'Cancel task',
        cancelLabel: 'Keep running',
        tone: 'danger',
        details: (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-3 text-sm">
            <dt className="text-slate-500">Task</dt>
            <dd className="font-medium">{task.label}</dd>
            <dt className="text-slate-500">Environment</dt>
            <dd>{task.envName}</dd>
            <dt className="text-slate-500">ID</dt>
            <dd className="break-all font-mono text-xs">{task.taskId}</dd>
          </dl>
        ),
      });
      if (!ok) return;
      try {
        const res = await execute(env, {
          categoryId: task.categoryId,
          operationId: monitor.cancelOperationId,
          values: { [monitor.taskIdField]: task.taskId },
        });
        if (!res) return;
        if (res.ok) {
          patch(taskId, { cancelRequested: true });
          toast({ tone: 'info', title: 'Cancellation requested', description: 'The task will stop after its current batch.' });
          void refreshTask(taskId);
        } else {
          toast({ tone: 'error', title: 'Cancel failed', description: `${res.status} ${res.statusText}` });
        }
      } catch (err) {
        toast({ tone: 'error', title: 'Cancel failed', description: err instanceof Error ? err.message : undefined });
      }
    },
    [confirm, execute, getEnvironment, patch, refreshTask, toast],
  );

  const removeTask = useCallback((taskId: string) => setTasks((list) => list.filter((t) => t.taskId !== taskId)), []);
  const clearFinished = useCallback(() => setTasks((list) => list.filter(isTaskActive)), []);

  return (
    <TaskContext.Provider value={{ tasks, trackTask, refreshTask, cancelTask, removeTask, clearFinished }}>{children}</TaskContext.Provider>
  );
}

export function useTasks(): TaskContextValue {
  const ctx = useContext(TaskContext);
  if (!ctx) throw new Error('useTasks must be used within TaskProvider');
  return ctx;
}
