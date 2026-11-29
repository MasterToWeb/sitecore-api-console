'use client';

import { ExternalLink, Globe, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/operations/response-viewer';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { ProgressBar } from '@/components/ui/progress';
import { api, ApiError } from '@/lib/client/api';
import type { DeviceFlowStart, EnvironmentSummary } from '@/lib/types';

type Phase = 'starting' | 'waiting' | 'expired' | 'error';

/** Interactive sign-in using the OAuth device flow, the same mechanism as `dotnet sitecore login`. */
export function DeviceSignInModal({
  environment,
  initialError,
  onClose,
}: {
  environment: EnvironmentSummary;
  initialError?: string;
  onClose: (result: EnvironmentSummary | null) => void;
}) {
  const [phase, setPhase] = useState<Phase>('starting');
  const [flow, setFlow] = useState<DeviceFlowStart | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [message, setMessage] = useState<string | undefined>(initialError);
  const attempt = useRef(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const start = useCallback(async () => {
    const id = ++attempt.current;
    setPhase('starting');
    setFlow(null);
    try {
      const started = await api.startDeviceFlow(environment.id);
      if (id !== attempt.current) return;
      setFlow(started);
      setStartedAt(Date.now());
      setPhase('waiting');
    } catch (err) {
      if (id !== attempt.current) return;
      setMessage(err instanceof ApiError ? err.message : 'Could not start browser sign-in.');
      setPhase('error');
    }
  }, [environment.id]);

  useEffect(() => {
    void start();
  }, [start]);

  useEffect(() => {
    if (phase !== 'waiting' || !flow) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const poll = async (delaySeconds: number) => {
      timer = setTimeout(async () => {
        if (cancelled) return;
        try {
          const result = await api.pollDeviceFlow(environment.id, flow.flowId);
          if (cancelled) return;
          if (result.status === 'pending') void poll(result.interval);
          else if (result.status === 'complete') onCloseRef.current(result.environment);
          else {
            setMessage(result.message);
            setPhase(result.status === 'expired' ? 'expired' : 'error');
          }
        } catch (err) {
          if (cancelled) return;
          setMessage(err instanceof ApiError ? err.message : 'Sign-in failed.');
          setPhase('error');
        }
      }, delaySeconds * 1000);
    };

    void poll(flow.interval);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [phase, flow, environment.id]);

  const totalMs = (flow?.expiresIn ?? 0) * 1000;
  const remainingMs = Math.max(0, totalMs - (now - startedAt));
  const remainingPct = totalMs ? (remainingMs / totalMs) * 100 : 0;
  const mm = Math.floor(remainingMs / 60_000);
  const ss = String(Math.floor((remainingMs % 60_000) / 1000)).padStart(2, '0');
  const signInUrl = flow?.verificationUriComplete ?? flow?.verificationUri;

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose(null)}
      title={`Sign in to ${environment.name}`}
      description="Approve this sign-in in your browser, the same way the Sitecore CLI logs in."
      icon={
        <div className="rounded-full bg-slate-100 p-2.5 text-slate-700">
          <Globe className="h-5 w-5" />
        </div>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onClose(null)}>
            Cancel
          </Button>
          {(phase === 'expired' || phase === 'error') && (
            <Button
              onClick={() => {
                setMessage(undefined);
                void start();
              }}
            >
              <RefreshCw className="h-4 w-4" /> Get a new code
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        {message && (
          <div className={phase === 'error' ? 'rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700' : 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800'}>
            {message}
          </div>
        )}

        {phase === 'starting' && (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">Requesting a sign-in code from Identity Server…</p>
            <ProgressBar value={null} label="Requesting sign-in code" />
          </div>
        )}

        {phase === 'waiting' && flow && (
          <>
            <ol className="space-y-4 text-sm text-slate-700">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">1</span>
                <div className="space-y-2">
                  <p>Open the Sitecore sign-in page and log in.</p>
                  <Button size="sm" onClick={() => window.open(signInUrl, '_blank', 'noopener,noreferrer')}>
                    <ExternalLink className="h-3.5 w-3.5" /> Open sign-in page
                  </Button>
                </div>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">2</span>
                <div className="min-w-0 flex-1 space-y-2">
                  <p>Confirm the code shown matches:</p>
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-slate-100 px-4 py-2 font-mono text-2xl font-semibold tracking-[0.25em] text-slate-900">{flow.userCode}</span>
                    <CopyButton text={flow.userCode} />
                  </div>
                  {!flow.verificationUriComplete && (
                    <p className="break-all text-xs text-slate-500">
                      Enter it at <span className="font-mono">{flow.verificationUri}</span>
                    </p>
                  )}
                </div>
              </li>
            </ol>

            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600">Waiting for approval…</span>
                <span className="font-mono text-slate-500">
                  Code expires in {mm}:{ss}
                </span>
              </div>
              <ProgressBar value={remainingPct} tone={remainingPct < 20 ? 'warning' : 'default'} size="sm" label="Time remaining" />
            </div>

            <p className="text-xs text-slate-500">
              {environment.saveCredentials
                ? 'You will stay signed in: the refresh token is encrypted and stored on this machine.'
                : 'The session lasts until the token expires or the app restarts.'}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
