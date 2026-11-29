'use client';

import { Check, ChevronsUpDown, LogIn, LogOut, Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useEnvironments } from '@/components/providers/environment-provider';
import { cn, envColorClasses, formatRelative } from '@/lib/utils';

export function EnvironmentSwitcher() {
  const { environments, activeEnvironment, setActiveId, isConnected, requestConnection, disconnect, openEditor, loading } = useEnvironments();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (loading) return <div className="h-14 animate-pulse rounded-lg bg-slate-800" />;

  if (!activeEnvironment) {
    return (
      <button
        onClick={() => openEditor()}
        className="flex w-full items-center gap-2 rounded-lg border border-dashed border-slate-600 px-3 py-3 text-sm text-slate-300 hover:border-slate-400 hover:text-white"
      >
        <Plus className="h-4 w-4" /> Add an environment
      </button>
    );
  }

  const connected = isConnected(activeEnvironment);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-lg bg-slate-800 px-3 py-2.5 text-left hover:bg-slate-700"
      >
        <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', envColorClasses[activeEnvironment.color]?.dot)} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-white">{activeEnvironment.name}</span>
          <span className={cn('block text-xs', connected ? 'text-emerald-400' : 'text-slate-400')}>
            {connected ? `Connected · expires ${formatRelative(activeEnvironment.connection.expiresAt)}` : 'Not connected'}
          </span>
        </span>
        <ChevronsUpDown className="h-4 w-4 text-slate-400" />
      </button>

      <div className="mt-2 flex gap-2">
        {connected ? (
          <button
            onClick={() => disconnect(activeEnvironment)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        ) : (
          <button
            onClick={() => requestConnection(activeEnvironment)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-brand-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
          >
            <LogIn className="h-3.5 w-3.5" /> Sign in
          </button>
        )}
        <button
          onClick={() => openEditor(activeEnvironment)}
          className="flex items-center justify-center rounded-md px-2 py-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Edit environment"
          title="Edit environment"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-[3.75rem] z-30 overflow-hidden rounded-lg border border-slate-700 bg-slate-800 shadow-xl" role="listbox">
          <ul className="max-h-72 overflow-y-auto py-1">
            {environments.map((env) => (
              <li key={env.id}>
                <button
                  role="option"
                  aria-selected={env.id === activeEnvironment.id}
                  onClick={() => {
                    setActiveId(env.id);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-slate-200 hover:bg-slate-700"
                >
                  <span className={cn('h-2 w-2 shrink-0 rounded-full', envColorClasses[env.color]?.dot)} />
                  <span className="min-w-0 flex-1 truncate">{env.name}</span>
                  {isConnected(env) && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Connected" />}
                  {env.id === activeEnvironment.id && <Check className="h-4 w-4 text-slate-300" />}
                </button>
              </li>
            ))}
          </ul>
          <button
            onClick={() => {
              setOpen(false);
              openEditor();
            }}
            className="flex w-full items-center gap-2 border-t border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <Plus className="h-4 w-4" /> Add environment
          </button>
        </div>
      )}
    </div>
  );
}
