'use client';

import { ShieldAlert, HelpCircle } from 'lucide-react';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  details?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
  /** User must type this exact text to enable the confirm button. */
  requireText?: string;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState('');
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((opts) => {
    resolver.current?.(false);
    setTyped('');
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (result: boolean) => {
    resolver.current?.(result);
    resolver.current = null;
    setOptions(null);
  };

  const danger = options?.tone === 'danger';
  const canConfirm = !options?.requireText || typed.trim() === options.requireText;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={options !== null}
        onOpenChange={(open) => !open && close(false)}
        size="md"
        title={options?.title}
        icon={
          <div className={danger ? 'rounded-full bg-brand-50 p-2.5 text-brand-600' : 'rounded-full bg-sky-50 p-2.5 text-sky-600'}>
            {danger ? <ShieldAlert className="h-5 w-5" /> : <HelpCircle className="h-5 w-5" />}
          </div>
        }
        description={options?.message}
        footer={
          <>
            <Button variant="outline" onClick={() => close(false)}>
              {options?.cancelLabel ?? 'Cancel'}
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} disabled={!canConfirm} onClick={() => close(true)} autoFocus={!options?.requireText}>
              {options?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        {(options?.details || options?.requireText) && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canConfirm) close(true);
            }}
          >
            {options.details}
            {options.requireText && (
              <Field
                label={
                  <>
                    Type <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-900">{options.requireText}</span> to confirm
                  </>
                }
                htmlFor="confirm-text"
              >
                <Input id="confirm-text" autoComplete="off" autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} />
              </Field>
            )}
          </form>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used within ConfirmProvider');
  return ctx;
}
