'use client';

import { CheckCircle2, CircleDashed, KeyRound, Lock, LogIn, LogOut, Pencil, Plus, Server, ShieldOff, Terminal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CliImportModal } from '@/components/environments/cli-import-modal';
import { useEnvironments } from '@/components/providers/environment-provider';
import { useToast } from '@/components/providers/toast-provider';
import { Button } from '@/components/ui/button';
import { Badge, Card, EmptyState } from '@/components/ui/misc';
import { cn, envColorClasses, formatRelative } from '@/lib/utils';

const AUTH_LABELS = { device_code: 'Browser sign-in', password: 'Password', client_credentials: 'Client credentials' } as const;

export default function EnvironmentsPage() {
  const { environments, loading, activeEnvironment, setActiveId, isConnected, requestConnection, disconnect, openEditor, removeEnvironment, refresh } =
    useEnvironments();
  const toast = useToast();
  const [importOpen, setImportOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Environments</h1>
          <p className="mt-1 text-slate-600">Manage Sitecore instances and their credentials. Secrets are encrypted and stored on this machine only.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <Terminal className="h-4 w-4" /> Import from Sitecore CLI
          </Button>
          <Button onClick={() => openEditor()}>
            <Plus className="h-4 w-4" /> Add environment
          </Button>
        </div>
      </div>

      <CliImportModal
        open={importOpen}
        onClose={(created) => {
          setImportOpen(false);
          if (created?.length) {
            void refresh();
            setActiveId(created[0].id);
            toast({ tone: 'success', title: `Imported ${created.length} environment${created.length > 1 ? 's' : ''}`, description: created.map((e) => e.name).join(', ') });
          }
        }}
      />

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-xl bg-slate-200" />
          ))}
        </div>
      ) : environments.length === 0 ? (
        <EmptyState
          icon={<Server className="h-8 w-8" />}
          title="No environments yet"
          description="Add your first Sitecore environment with its CM and Identity Server URLs."
          action={<Button onClick={() => openEditor()}>Add environment</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {environments.map((env) => {
            const connected = isConnected(env);
            const active = env.id === activeEnvironment?.id;
            return (
              <Card key={env.id} className={cn('flex flex-col', active && 'ring-2 ring-slate-900')}>
                <div className="flex items-start justify-between gap-3 px-5 pt-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={cn('h-3 w-3 shrink-0 rounded-full', envColorClasses[env.color]?.dot)} />
                    <h3 className="truncate text-lg font-semibold text-slate-900">{env.name}</h3>
                    {active && <Badge>Active</Badge>}
                  </div>
                  {connected ? (
                    <Badge tone="green">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                    </Badge>
                  ) : (
                    <Badge>
                      <CircleDashed className="h-3 w-3" /> Not connected
                    </Badge>
                  )}
                </div>

                <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 px-5 py-4 text-sm">
                  <dt className="text-slate-500">CM</dt>
                  <dd className="truncate font-mono text-xs leading-5 text-slate-700" title={env.cmUrl}>{env.cmUrl}</dd>
                  <dt className="text-slate-500">Identity</dt>
                  <dd className="truncate font-mono text-xs leading-5 text-slate-700" title={env.identityUrl}>{env.identityUrl}</dd>
                  <dt className="text-slate-500">Auth</dt>
                  <dd className="text-slate-700">
                    {env.grantType === 'password' ? `Password · ${env.username || 'no user'}` : AUTH_LABELS[env.grantType]} · <span className="font-mono text-xs">{env.clientId}</span>
                  </dd>
                  {connected && (
                    <>
                      <dt className="text-slate-500">Token</dt>
                      <dd className="text-slate-700">Expires {formatRelative(env.connection.expiresAt)}</dd>
                    </>
                  )}
                </dl>

                <div className="flex flex-wrap gap-2 px-5 pb-4">
                  {env.saveCredentials ? (
                    <Badge tone="violet">
                      <Lock className="h-3 w-3" /> {env.grantType === 'device_code' ? 'Stay signed in' : 'Credentials saved'}
                    </Badge>
                  ) : (
                    <Badge>
                      <KeyRound className="h-3 w-3" /> Prompt on sign-in
                    </Badge>
                  )}
                  {env.allowInsecureTls && (
                    <Badge tone="amber">
                      <ShieldOff className="h-3 w-3" /> Untrusted TLS allowed
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
                  {connected ? (
                    <Button size="sm" variant="outline" onClick={() => disconnect(env)}>
                      <LogOut className="h-3.5 w-3.5" /> Sign out
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => requestConnection(env)}>
                      <LogIn className="h-3.5 w-3.5" /> Sign in
                    </Button>
                  )}
                  {!active && (
                    <Button size="sm" variant="ghost" onClick={() => setActiveId(env.id)}>
                      Make active
                    </Button>
                  )}
                  <div className="ml-auto flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => openEditor(env)} aria-label={`Edit ${env.name}`}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-brand-700 hover:bg-brand-50" onClick={() => removeEnvironment(env)} aria-label={`Delete ${env.name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
