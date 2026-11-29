'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ConnectModal } from '@/components/environments/connect-modal';
import { EnvironmentFormModal } from '@/components/environments/environment-form-modal';
import { api, ApiError } from '@/lib/client/api';
import type { EnvironmentSummary } from '@/lib/types';
import { useConfirm } from './confirm-provider';
import { useToast } from './toast-provider';

const ACTIVE_KEY = 'sitecore-apis:active-environment';

interface EnvironmentContextValue {
  environments: EnvironmentSummary[];
  loading: boolean;
  activeEnvironment: EnvironmentSummary | undefined;
  setActiveId: (id: string) => void;
  getEnvironment: (id: string) => EnvironmentSummary | undefined;
  isConnected: (env: EnvironmentSummary | undefined) => boolean;
  refresh: () => Promise<void>;
  /** Ensures a valid token, prompting for credentials if needed. Resolves to false if the user cancels. */
  requestConnection: (env: EnvironmentSummary, error?: string) => Promise<boolean>;
  disconnect: (env: EnvironmentSummary) => Promise<void>;
  openEditor: (env?: EnvironmentSummary) => void;
  removeEnvironment: (env: EnvironmentSummary) => Promise<void>;
  /** Mark an environment as disconnected after the server reports AUTH_REQUIRED. */
  markDisconnected: (envId: string) => void;
}

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null);

export function EnvironmentProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [environments, setEnvironments] = useState<EnvironmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveIdState] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [editor, setEditor] = useState<{ open: boolean; env?: EnvironmentSummary }>({ open: false });
  const [connecting, setConnecting] = useState<{ env: EnvironmentSummary; error?: string } | null>(null);
  const connectResolver = useRef<((ok: boolean) => void) | null>(null);

  const upsert = useCallback((env: EnvironmentSummary) => {
    setEnvironments((list) => (list.some((e) => e.id === env.id) ? list.map((e) => (e.id === env.id ? env : e)) : [...list, env]));
  }, []);

  const refresh = useCallback(async () => {
    try {
      setEnvironments(await api.listEnvironments());
    } catch (err) {
      toast({ tone: 'error', title: 'Could not load environments', description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    setActiveIdState(localStorage.getItem(ACTIVE_KEY));
    void refresh();
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const setActiveId = useCallback((id: string) => {
    setActiveIdState(id);
    localStorage.setItem(ACTIVE_KEY, id);
  }, []);

  const activeEnvironment = useMemo(
    () => environments.find((e) => e.id === activeId) ?? environments[0],
    [environments, activeId],
  );

  const isConnected = useCallback(
    (env: EnvironmentSummary | undefined) =>
      Boolean(env?.connection.connected && (!env.connection.expiresAt || new Date(env.connection.expiresAt).getTime() > now)),
    [now],
  );

  const getEnvironment = useCallback((id: string) => environments.find((e) => e.id === id), [environments]);

  const canAutoConnect = (env: EnvironmentSummary) =>
    env.hasRefreshToken ||
    (env.saveCredentials &&
      (env.grantType === 'password'
        ? Boolean(env.username && env.hasPassword)
        : env.grantType === 'client_credentials' && env.hasClientSecret));

  const requestConnection = useCallback(
    async (env: EnvironmentSummary, error?: string) => {
      if (!error && isConnected(env)) return true;
      if (!error && canAutoConnect(env)) {
        try {
          upsert(await api.connect(env.id));
          return true;
        } catch (err) {
          error = err instanceof ApiError ? err.message : 'Unable to connect.';
        }
      }
      connectResolver.current?.(false);
      setConnecting({ env, error });
      return new Promise<boolean>((resolve) => {
        connectResolver.current = resolve;
      });
    },
    [isConnected, upsert],
  );

  const onConnectClosed = (result: EnvironmentSummary | null) => {
    if (result) {
      upsert(result);
      toast({ tone: 'success', title: `Connected to ${result.name}` });
    }
    connectResolver.current?.(Boolean(result));
    connectResolver.current = null;
    setConnecting(null);
  };

  const disconnect = useCallback(
    async (env: EnvironmentSummary) => {
      upsert(await api.disconnect(env.id));
      toast({ tone: 'info', title: `Signed out of ${env.name}` });
    },
    [toast, upsert],
  );

  const markDisconnected = useCallback((envId: string) => {
    setEnvironments((list) => list.map((e) => (e.id === envId ? { ...e, connection: { connected: false } } : e)));
  }, []);

  const removeEnvironment = useCallback(
    async (env: EnvironmentSummary) => {
      const ok = await confirm({
        title: `Delete ${env.name}?`,
        message: 'The environment and any saved credentials will be removed from this machine. This cannot be undone.',
        confirmLabel: 'Delete environment',
        tone: 'danger',
      });
      if (!ok) return;
      try {
        await api.deleteEnvironment(env.id);
        setEnvironments((list) => list.filter((e) => e.id !== env.id));
        toast({ tone: 'success', title: `${env.name} deleted` });
      } catch (err) {
        toast({ tone: 'error', title: 'Delete failed', description: err instanceof Error ? err.message : undefined });
      }
    },
    [confirm, toast],
  );

  const value: EnvironmentContextValue = {
    environments,
    loading,
    activeEnvironment,
    setActiveId,
    getEnvironment,
    isConnected,
    refresh,
    requestConnection,
    disconnect,
    openEditor: (env) => setEditor({ open: true, env }),
    removeEnvironment,
    markDisconnected,
  };

  return (
    <EnvironmentContext.Provider value={value}>
      {children}
      <EnvironmentFormModal
        open={editor.open}
        environment={editor.env}
        onClose={(saved) => {
          setEditor({ open: false });
          if (saved) {
            upsert(saved);
            if (!editor.env) setActiveId(saved.id);
            toast({ tone: 'success', title: editor.env ? 'Environment updated' : 'Environment added', description: saved.name });
          }
        }}
      />
      <ConnectModal environment={connecting?.env ?? null} initialError={connecting?.error} onClose={onConnectClosed} />
    </EnvironmentContext.Provider>
  );
}

export function useEnvironments(): EnvironmentContextValue {
  const ctx = useContext(EnvironmentContext);
  if (!ctx) throw new Error('useEnvironments must be used within EnvironmentProvider');
  return ctx;
}
