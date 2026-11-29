'use client';

import { Server, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { api, ApiError } from '@/lib/client/api';
import { ENVIRONMENT_COLORS, GRANT_DEFAULTS, type EnvironmentInput, type EnvironmentSummary, type GrantType } from '@/lib/types';
import { cn, envColorClasses } from '@/lib/utils';

const DEFAULTS: EnvironmentInput = {
  name: '',
  color: 'sky',
  cmUrl: '',
  identityUrl: '',
  grantType: 'device_code',
  clientId: GRANT_DEFAULTS.device_code.clientId,
  clientSecret: '',
  scope: GRANT_DEFAULTS.device_code.scope,
  username: '',
  password: '',
  saveCredentials: true,
  allowInsecureTls: false,
};

export function EnvironmentFormModal({
  open,
  environment,
  onClose,
}: {
  open: boolean;
  environment?: EnvironmentSummary | null;
  onClose: (saved: EnvironmentSummary | null) => void;
}) {
  const [form, setForm] = useState<EnvironmentInput>(DEFAULTS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const editing = Boolean(environment);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setError(undefined);
    setForm(
      environment
        ? {
            name: environment.name,
            color: environment.color,
            cmUrl: environment.cmUrl,
            identityUrl: environment.identityUrl,
            grantType: environment.grantType,
            clientId: environment.clientId,
            scope: environment.scope,
            username: environment.username,
            saveCredentials: environment.saveCredentials,
            allowInsecureTls: environment.allowInsecureTls,
            password: '',
            clientSecret: '',
          }
        : DEFAULTS,
    );
  }, [open, environment]);

  const set = <K extends keyof EnvironmentInput>(key: K, value: EnvironmentInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const changeGrant = (grantType: GrantType) =>
    setForm((f) => {
      const prev = GRANT_DEFAULTS[f.grantType];
      const untouched = (f.clientId === prev.clientId || !f.clientId) && f.scope === prev.scope;
      return untouched ? { ...f, grantType, ...GRANT_DEFAULTS[grantType] } : { ...f, grantType };
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError(undefined);
    try {
      const saved = environment ? await api.updateEnvironment(environment.id, form) : await api.createEnvironment(form);
      onClose(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors ?? {});
        setError(err.message);
      } else {
        setError('Unable to save environment.');
      }
    } finally {
      setBusy(false);
    }
  };

  const isPassword = form.grantType === 'password';
  const isDevice = form.grantType === 'device_code';

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose(null)}
      locked={busy}
      size="lg"
      title={editing ? `Edit ${environment?.name}` : 'Add environment'}
      description="Connection details for a Sitecore instance and its Identity Server."
      icon={
        <div className="rounded-full bg-slate-100 p-2.5 text-slate-700">
          <Server className="h-5 w-5" />
        </div>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onClose(null)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="environment-form" loading={busy}>
            {editing ? 'Save changes' : 'Add environment'}
          </Button>
        </>
      }
    >
      <form id="environment-form" onSubmit={submit} className="space-y-6">
        {error && <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700">{error}</div>}

        <section className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <Field label="Name" htmlFor="env-name" required error={errors.name}>
            <Input id="env-name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Production" invalid={!!errors.name} autoFocus />
          </Field>
          <Field label="Color">
            <div className="flex h-9 items-center gap-1.5">
              {ENVIRONMENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  aria-pressed={form.color === c}
                  onClick={() => set('color', c)}
                  className={cn('h-6 w-6 rounded-full ring-offset-2', envColorClasses[c].dot, form.color === c && 'ring-2 ring-slate-900')}
                />
              ))}
            </div>
          </Field>
        </section>

        <section className="space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Endpoints</h4>
          <Field label="Content Management (CM) URL" htmlFor="env-cm" required error={errors.cmUrl} help="Base URL of the CM instance, e.g. https://xp.cm.local">
            <Input id="env-cm" value={form.cmUrl} onChange={(e) => set('cmUrl', e.target.value)} placeholder="https://xp.cm.local" invalid={!!errors.cmUrl} />
          </Field>
          <Field label="Identity Server URL" htmlFor="env-id" required error={errors.identityUrl} help="The authority used by `dotnet sitecore login`, e.g. https://xp.identityserver.local">
            <Input id="env-id" value={form.identityUrl} onChange={(e) => set('identityUrl', e.target.value)} placeholder="https://xp.identityserver.local" invalid={!!errors.identityUrl} />
          </Field>
        </section>

        <section className="space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Authentication (OAuth2)</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Sign-in method" htmlFor="env-grant">
              <Select id="env-grant" value={form.grantType} onChange={(e) => changeGrant(e.target.value as GrantType)}>
                <option value="device_code">Browser sign-in (Sitecore CLI style)</option>
                <option value="password">Username &amp; password</option>
                <option value="client_credentials">Client credentials (non-interactive)</option>
              </Select>
            </Field>
            <Field
              label="Client ID"
              htmlFor="env-client"
              required
              error={errors.clientId}
              help={isDevice ? 'Device is the built-in client used by the Sitecore CLI.' : 'Must match a client configured on the Identity Server.'}
            >
              <Input id="env-client" value={form.clientId} onChange={(e) => set('clientId', e.target.value)} invalid={!!errors.clientId} />
            </Field>
          </div>
          <Field
            label="Scope"
            htmlFor="env-scope"
            help={isDevice ? 'Leave blank to request all scopes allowed for the client (recommended).' : 'Space-separated scopes.'}
          >
            <Input id="env-scope" value={form.scope} onChange={(e) => set('scope', e.target.value)} placeholder={isDevice ? 'Client defaults' : undefined} />
          </Field>

          <Checkbox
            label={isDevice ? 'Stay signed in' : 'Save credentials'}
            description={
              isDevice
                ? 'Encrypt and store the refresh token on this machine so you only sign in with the browser occasionally.'
                : "Encrypt and store credentials on this machine so you can reconnect automatically. Otherwise you'll be prompted when signing in."
            }
            checked={form.saveCredentials}
            onChange={(e) => set('saveCredentials', e.target.checked)}
          />

          {form.saveCredentials && !isDevice && (
            <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
              {isPassword && (
                <Field label="Username" htmlFor="env-user" error={errors.username}>
                  <Input id="env-user" autoComplete="off" value={form.username} onChange={(e) => set('username', e.target.value)} placeholder="sitecore\admin" invalid={!!errors.username} />
                </Field>
              )}
              {isPassword && (
                <Field label="Password" htmlFor="env-pass" help={environment?.hasPassword ? 'Saved. Leave blank to keep it.' : undefined}>
                  <Input id="env-pass" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set('password', e.target.value)} placeholder={environment?.hasPassword ? '••••••••' : ''} />
                </Field>
              )}
              <Field
                label="Client secret"
                htmlFor="env-secret"
                className="sm:col-span-2"
                help={environment?.hasClientSecret ? 'Saved. Leave blank to keep it.' : 'Leave blank if the client has no secret.'}
              >
                <Input id="env-secret" type="password" autoComplete="new-password" value={form.clientSecret} onChange={(e) => set('clientSecret', e.target.value)} placeholder={environment?.hasClientSecret ? '••••••••' : ''} />
              </Field>
            </div>
          )}
          {!form.saveCredentials && isPassword && (
            <Field label="Default username" htmlFor="env-user2" help="Pre-filled when signing in.">
              <Input id="env-user2" autoComplete="off" value={form.username} onChange={(e) => set('username', e.target.value)} placeholder="sitecore\admin" />
            </Field>
          )}
        </section>

        <section className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Advanced</h4>
          <Checkbox
            label="Allow untrusted TLS certificates"
            description="For local or development instances with self-signed certificates only."
            checked={form.allowInsecureTls}
            onChange={(e) => set('allowInsecureTls', e.target.checked)}
          />
          {form.allowInsecureTls && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              Certificate validation is disabled for this environment. Do not use this for production instances.
            </div>
          )}
        </section>
      </form>
    </Modal>
  );
}
