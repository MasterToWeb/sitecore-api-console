'use client';

import { KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { api, ApiError } from '@/lib/client/api';
import type { EnvironmentSummary } from '@/lib/types';
import { DeviceSignInModal } from './device-sign-in-modal';

export function ConnectModal({
  environment,
  initialError,
  onClose,
}: {
  environment: EnvironmentSummary | null;
  initialError?: string;
  onClose: (result: EnvironmentSummary | null) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!environment) return;
    setUsername(environment.username);
    setPassword('');
    setClientSecret('');
    setError(initialError);
  }, [environment, initialError]);

  if (!environment) return <Modal open={false} onOpenChange={() => undefined} title="" />;
  if (environment.grantType === 'device_code') {
    return <DeviceSignInModal key={environment.id} environment={environment} initialError={initialError} onClose={onClose} />;
  }

  const isPassword = environment.grantType === 'password';
  const needsPassword = isPassword && !environment.hasPassword;
  const needsSecret = !environment.hasClientSecret;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const updated = await api.connect(environment.id, {
        username: isPassword ? username : undefined,
        password: password || undefined,
        clientSecret: clientSecret || undefined,
      });
      onClose(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to connect.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose(null)}
      locked={busy}
      title={`Sign in to ${environment.name}`}
      description={<>Requests a token from <span className="font-mono text-xs">{environment.identityUrl}</span></>}
      icon={
        <div className="rounded-full bg-slate-100 p-2.5 text-slate-700">
          <KeyRound className="h-5 w-5" />
        </div>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onClose(null)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="connect-form" loading={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </>
      }
    >
      <form id="connect-form" className="space-y-4" onSubmit={submit}>
        {error && <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700">{error}</div>}
        {isPassword && (
          <Field label="Username" htmlFor="connect-username" required>
            <Input id="connect-username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="sitecore\admin" required />
          </Field>
        )}
        {isPassword && (
          <Field
            label="Password"
            htmlFor="connect-password"
            required={needsPassword}
            help={environment.hasPassword ? 'Leave blank to use the saved password.' : undefined}
          >
            <Input
              id="connect-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required={needsPassword}
              autoFocus
            />
          </Field>
        )}
        {(!isPassword || needsSecret) && (
          <Field
            label="Client secret"
            htmlFor="connect-secret"
            required={!isPassword && needsSecret}
            help={
              environment.hasClientSecret
                ? 'Leave blank to use the saved client secret.'
                : isPassword
                  ? 'Only required if the Identity Server client requires a secret.'
                  : undefined
            }
          >
            <Input
              id="connect-secret"
              type="password"
              autoComplete="off"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              required={!isPassword && needsSecret}
            />
          </Field>
        )}
        {!environment.saveCredentials && (
          <p className="text-xs text-slate-500">Credentials are used once to obtain a token and are not stored.</p>
        )}
      </form>
    </Modal>
  );
}
