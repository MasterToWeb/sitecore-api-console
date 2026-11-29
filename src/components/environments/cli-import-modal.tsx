'use client';

import { FileJson, Terminal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { Badge } from '@/components/ui/misc';
import { api, ApiError } from '@/lib/client/api';
import type { EnvironmentSummary } from '@/lib/types';

interface EndpointPreview {
  key: string;
  host: string;
  authority: string;
  clientCredentials: boolean;
  hasRefreshToken: boolean;
}

function readEndpoints(json: unknown): EndpointPreview[] {
  const endpoints = (json as { endpoints?: Record<string, Record<string, unknown>> } | null)?.endpoints;
  if (!endpoints || typeof endpoints !== 'object') return [];
  return Object.entries(endpoints)
    .filter(([, e]) => typeof e?.host === 'string' && typeof e?.authority === 'string')
    .map(([key, e]) => ({
      key,
      host: e.host as string,
      authority: e.authority as string,
      clientCredentials: e.useClientCredentials === true,
      hasRefreshToken: typeof e.refreshToken === 'string' && e.refreshToken.length > 0,
    }));
}

export function CliImportModal({ open, onClose }: { open: boolean; onClose: (created: EnvironmentSummary[] | null) => void }) {
  const [userJson, setUserJson] = useState<unknown>(null);
  const [fileName, setFileName] = useState<string>();
  const [endpoints, setEndpoints] = useState<EndpointPreview[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setUserJson(null);
    setFileName(undefined);
    setEndpoints([]);
    setSelected(new Set());
    setError(undefined);
  }, [open]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(undefined);
    setFileName(file.name);
    try {
      const json = JSON.parse(await file.text());
      const found = readEndpoints(json);
      if (found.length === 0) throw new Error('No endpoints with a host and authority were found.');
      setUserJson(json);
      setEndpoints(found);
      setSelected(new Set(found.map((e) => e.key)));
    } catch (err) {
      setUserJson(null);
      setEndpoints([]);
      setError(err instanceof SyntaxError ? 'The file is not valid JSON.' : err instanceof Error ? err.message : 'Unable to read file.');
    }
  };

  const toggle = (key: string, checked: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      onClose(await api.importFromCli({ userJson, endpoints: [...selected] }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose(null)}
      locked={busy}
      size="lg"
      title="Import from Sitecore CLI"
      description={
        <>
          Select the <span className="font-mono">.sitecore/user.json</span> file created by <span className="font-mono">dotnet sitecore login</span> in your project folder.
        </>
      }
      icon={
        <div className="rounded-full bg-slate-100 p-2.5 text-slate-700">
          <Terminal className="h-5 w-5" />
        </div>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => onClose(null)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy} disabled={selected.size === 0}>
            Import {selected.size > 0 ? `${selected.size} environment${selected.size > 1 ? 's' : ''}` : ''}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700">{error}</div>}

        <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 px-4 py-4 hover:border-slate-400 hover:bg-slate-50">
          <FileJson className="h-6 w-6 text-slate-400" />
          <span className="text-sm text-slate-700">{fileName ?? 'Choose user.json…'}</span>
          <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>

        {endpoints.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {endpoints.map((e) => (
              <li key={e.key} className="px-4 py-3">
                <Checkbox
                  checked={selected.has(e.key)}
                  onChange={(ev) => toggle(e.key, ev.target.checked)}
                  label={
                    <span className="flex flex-wrap items-center gap-2">
                      {e.key}
                      <Badge tone={e.clientCredentials ? 'violet' : 'blue'}>{e.clientCredentials ? 'Client credentials' : 'Browser sign-in'}</Badge>
                      {e.hasRefreshToken && <Badge tone="green">Signed in</Badge>}
                    </span>
                  }
                  description={
                    <span className="font-mono">
                      {e.host} · {e.authority}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-slate-500">
          Tokens and secrets are encrypted and stored on this machine. Identity Server may issue single-use refresh tokens, so after this app
          refreshes its session the CLI might ask you to log in again (and vice versa).
        </p>
      </div>
    </Modal>
  );
}
