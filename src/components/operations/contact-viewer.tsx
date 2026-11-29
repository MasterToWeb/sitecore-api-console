'use client';

import { ChevronDown, ChevronRight, GitMerge, History, Mail, Phone, Trash2, TriangleAlert, UserRound } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useMemo, useState } from 'react';
import { useConfirm } from '@/components/providers/confirm-provider';
import { useToast } from '@/components/providers/toast-provider';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardHeader } from '@/components/ui/misc';
import { getOperation } from '@/lib/api-registry';
import { contactProfile, isContactDetails, xdbContactTools, type ContactDetails, type ContactInteractionInfo } from '@/lib/api-registry/categories/xdb-contact-tools';
import { useExecute } from '@/lib/client/use-execute';
import type { EnvironmentSummary } from '@/lib/types';
import { cn, envColorClasses, formatDateTime, formatDuration, formatNumber } from '@/lib/utils';
import { CopyButton } from './response-viewer';

const CATEGORY = xdbContactTools.id;
const viewHref = (id: string) => `/apis/${CATEGORY}/contact-get?contactId=${encodeURIComponent(id)}`;

function durationBetween(start: string, end: string): string {
  const ms = new Date(end).getTime() - new Date(start).getTime();
  return Number.isFinite(ms) && ms >= 0 ? formatDuration(ms) : '—';
}

function errorDetail(body: unknown, fallback: string): string {
  const b = body as Record<string, unknown> | null;
  const message = b && typeof b === 'object' ? (b.message ?? b.Message ?? b.ExceptionMessage) : undefined;
  return typeof message === 'string' ? message : fallback;
}

export function ContactViewer({ env, initial, limit }: { env: EnvironmentSummary; initial: ContactDetails; limit?: string }) {
  const execute = useExecute();
  const confirm = useConfirm();
  const toast = useToast();
  const [interactions, setInteractions] = useState<ContactInteractionInfo[]>(initial.interactions);
  const [truncated, setTruncated] = useState(initial.interactionsTruncated);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [filter, setFilter] = useState('');

  const sorted = useMemo(() => [...interactions].sort((a, b) => b.startDateTime.localeCompare(a.startDateTime)), [interactions]);
  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (i) =>
        i.userAgent?.toLowerCase().includes(q) ||
        i.siteName?.toLowerCase().includes(q) ||
        i.channelName?.toLowerCase().includes(q) ||
        i.events.some((e) => e.url?.toLowerCase().includes(q) || e.definitionName?.toLowerCase().includes(q)),
    );
  }, [sorted, filter]);
  const totalEvents = interactions.reduce((sum, i) => sum + i.eventCount, 0);
  const totalValue = interactions.reduce((sum, i) => sum + (i.engagementValue ?? 0), 0);

  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const loadOlder = async () => {
    const oldest = sorted[sorted.length - 1];
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const res = await execute(env, {
        categoryId: CATEGORY,
        operationId: 'contact-get',
        values: { contactId: initial.contactId, limit: limit || '200', before: oldest.startDateTime },
      });
      if (!res) return;
      if (!res.ok || !isContactDetails(res.body)) {
        toast({ tone: 'error', title: 'Could not load older interactions', description: errorDetail(res.body, `${res.status} ${res.statusText}`) });
        return;
      }
      const page = res.body;
      setInteractions((current) => {
        const known = new Set(current.map((i) => i.id));
        return [...current, ...page.interactions.filter((i) => !known.has(i.id))];
      });
      setTruncated(page.interactionsTruncated);
    } catch (err) {
      toast({ tone: 'error', title: 'Could not load older interactions', description: err instanceof Error ? err.message : undefined });
    } finally {
      setLoadingOlder(false);
    }
  };

  const remove = async () => {
    const spec = getOperation(CATEGORY, 'contact-delete')?.confirmation;
    const ok = await confirm({
      title: spec?.title ?? 'Delete this contact?',
      message: spec?.message ?? 'The contact and all its data are permanently deleted.',
      confirmLabel: spec?.confirmLabel ?? 'Delete contact',
      tone: 'danger',
      requireText: env.name,
      details: (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          <dt className="text-slate-500">Environment</dt>
          <dd className="flex items-center gap-2 font-medium">
            <span className={cn('h-2 w-2 rounded-full', envColorClasses[env.color]?.dot)} />
            {env.name}
          </dd>
          <dt className="text-slate-500">Contact</dt>
          <dd className="break-all font-mono text-xs">{initial.contactId}</dd>
          <dt className="text-slate-500">Interactions</dt>
          <dd>
            {formatNumber(interactions.length)}
            {truncated ? '+ (more not loaded)' : ''}
          </dd>
          {initial.merge.mergedContactIds.length > 0 && (
            <>
              <dt className="text-slate-500">Merged contacts</dt>
              <dd className="text-brand-700">{initial.merge.mergedContactIds.length} will also be deleted</dd>
            </>
          )}
        </dl>
      ),
    });
    if (!ok) return;

    setDeleting(true);
    try {
      const res = await execute(env, { categoryId: CATEGORY, operationId: 'contact-delete', values: { contactId: initial.contactId } });
      if (!res) return;
      if (res.ok) {
        setDeleted(true);
        toast({ tone: 'success', title: 'Contact deleted', description: initial.contactId });
      } else {
        toast({ tone: 'error', title: 'Delete failed', description: errorDetail(res.body, `${res.status} ${res.statusText}`) });
      }
    } catch (err) {
      toast({ tone: 'error', title: 'Delete failed', description: err instanceof Error ? err.message : undefined });
    } finally {
      setDeleting(false);
    }
  };

  if (deleted) {
    return (
      <Card className="flex items-center gap-3 border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-800">
        <Trash2 className="h-5 w-5" />
        <span>
          Contact <span className="font-mono">{initial.contactId}</span> was deleted from <strong>{env.name}</strong>. Search results update once the xDB index catches up.
        </span>
      </Card>
    );
  }

  const facetKeys = Object.keys(initial.facets ?? {});
  const profile = contactProfile(initial);
  const profileRows: Array<[string, string]> = [
    ['Name', [profile.title, profile.fullName].filter(Boolean).join(' ')],
    ['Job title', profile.jobTitle ?? ''],
    ['Email', profile.preferredEmail ?? ''],
    ...profile.otherEmails.map((e): [string, string] => [`Email (${e.key})`, e.value]),
    ['Phone', profile.preferredPhone ?? ''],
    ...profile.otherPhones.map((p): [string, string] => [`Phone (${p.key})`, p.value]),
    ['Gender', profile.gender ?? ''],
    ['Birthdate', profile.birthdate ? formatDateTime(profile.birthdate) : ''],
    ['Language', profile.preferredLanguage ?? ''],
  ].filter(([, value]) => value) as Array<[string, string]>;

  return (
    <div className="space-y-6">
      {/* Summary */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="rounded-full bg-slate-100 p-2.5 text-slate-700">
              <UserRound className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold text-slate-900">{profile.fullName ?? (initial.isKnown ? 'Unnamed contact' : 'Anonymous visitor')}</p>
              {(profile.preferredEmail || profile.preferredPhone) && (
                <p className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                  {profile.preferredEmail && (
                    <a href={`mailto:${profile.preferredEmail}`} className="inline-flex items-center gap-1.5 hover:underline">
                      <Mail className="h-3.5 w-3.5 text-slate-400" /> {profile.preferredEmail}
                    </a>
                  )}
                  {profile.preferredPhone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-slate-400" /> {profile.preferredPhone}
                    </span>
                  )}
                </p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="break-all font-mono text-xs text-slate-500">{initial.contactId}</span>
                <CopyButton text={initial.contactId} />
                <Badge tone={initial.isKnown ? 'green' : 'slate'}>{initial.isKnown ? 'Known' : 'Anonymous'}</Badge>
                {initial.merge.isObsolete && <Badge tone="amber">Merged (obsolete)</Badge>}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Created {formatDateTime(initial.created)} · Last modified {formatDateTime(initial.lastModified)}
              </p>
            </div>
          </div>
          <Button variant="danger" onClick={remove} loading={deleting}>
            {!deleting && <Trash2 className="h-4 w-4" />} Delete contact
          </Button>
        </div>
        <dl className="grid grid-cols-2 gap-px border-t border-slate-100 bg-slate-100 sm:grid-cols-4">
          {[
            ['Interactions', `${formatNumber(interactions.length)}${truncated ? '+' : ''}`],
            ['Events', formatNumber(totalEvents)],
            ['Engagement value', formatNumber(totalValue)],
            ['Identifiers', formatNumber(initial.identifiers.length)],
          ].map(([label, value]) => (
            <div key={label} className="bg-white px-5 py-3">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-lg font-semibold text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {(initial.merge.isObsolete || initial.merge.mergedContactIds.length > 0) && (
        <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          <GitMerge className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            {initial.merge.isObsolete && initial.merge.successorContactId && (
              <p>
                This contact was merged into{' '}
                <Link href={viewHref(initial.merge.successorContactId)} className="font-mono underline">
                  {initial.merge.successorContactId}
                </Link>
                .
              </p>
            )}
            {initial.merge.mergedContactIds.length > 0 && (
              <p>
                {initial.merge.mergedContactIds.length} contact{initial.merge.mergedContactIds.length > 1 ? 's were' : ' was'} merged into this one. Deleting this
                contact also deletes {initial.merge.mergedContactIds.length > 1 ? 'them' : 'it'}.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Identifiers */}
        <Card>
          <CardHeader title="Identifiers" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Source</th>
                  <th className="px-5 py-2 font-medium">Identifier</th>
                  <th className="px-5 py-2 font-medium">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {initial.identifiers.map((id) => (
                  <tr key={`${id.source}|${id.identifier}`}>
                    <td className="px-5 py-2 text-slate-700">{id.source}</td>
                    <td className="max-w-[16rem] truncate px-5 py-2 font-mono text-xs text-slate-600" title={id.identifier}>
                      {id.identifier}
                    </td>
                    <td className="px-5 py-2">
                      <Badge tone={id.type === 'Known' ? 'green' : 'slate'}>{id.type}</Badge>
                    </td>
                  </tr>
                ))}
                {initial.identifiers.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-5 py-3 text-slate-500">
                      No identifiers.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Facets */}
        <Card>
          <CardHeader title="Profile" description={profileRows.length ? undefined : 'No personal details are stored for this contact.'} />
          {profileRows.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-5 py-4 text-sm">
              {profileRows.map(([label, value]) => (
                <Fragment key={label}>
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="break-all text-slate-900">{value}</dd>
                </Fragment>
              ))}
            </dl>
          )}
          <div className="divide-y divide-slate-100 border-t border-slate-100">
            {facetKeys.map((key) => (
              <details key={key} className="group px-5 py-2.5">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-slate-800">
                  <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-90" />
                  Raw facet: {key}
                </summary>
                <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-slate-100">
                  {JSON.stringify(initial.facets[key], null, 2)}
                </pre>
              </details>
            ))}
          </div>
        </Card>
      </div>

      {/* Interactions */}
      <Card>
        <CardHeader
          title="Interactions"
          description={`${formatNumber(visible.length)} shown${filter ? ` (filtered from ${formatNumber(interactions.length)})` : ''}, newest first`}
          actions={
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by user agent, site, URL…"
              className="h-8 w-64 rounded-md border border-slate-300 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-slate-200"
            />
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="w-8 px-3 py-2" />
                <th className="px-3 py-2 font-medium">Started</th>
                <th className="px-3 py-2 font-medium">Duration</th>
                <th className="px-3 py-2 font-medium">Channel</th>
                <th className="px-3 py-2 font-medium">Site</th>
                <th className="px-3 py-2 font-medium">Location</th>
                <th className="px-3 py-2 font-medium">User agent</th>
                <th className="px-3 py-2 text-right font-medium">Events</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((i) => {
                const open = expanded.has(i.id);
                const location = [i.geo?.city, i.geo?.region, i.geo?.country].filter(Boolean).join(', ');
                return (
                  <Fragment key={i.id}>
                    <tr className={cn('cursor-pointer hover:bg-slate-50', open && 'bg-slate-50')} onClick={() => toggle(i.id)}>
                      <td className="px-3 py-2 text-slate-400">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-700">{formatDateTime(i.startDateTime)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500">{durationBetween(i.startDateTime, i.endDateTime)}</td>
                      <td className="px-3 py-2 text-slate-700" title={i.channelId}>
                        {i.channelName ?? <span className="font-mono text-xs">{i.channelId.slice(0, 8)}…</span>}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{i.siteName ?? '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{location || '—'}</td>
                      <td className="max-w-[18rem] truncate px-3 py-2 font-mono text-xs text-slate-500" title={i.userAgent ?? ''}>
                        {i.userAgent ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-700">{formatNumber(i.eventCount)}</td>
                      <td className="px-3 py-2 text-right text-slate-700">{formatNumber(i.engagementValue)}</td>
                    </tr>
                    {open && (
                      <tr>
                        <td colSpan={9} className="bg-slate-50 px-3 pb-3">
                          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-slate-50 text-slate-500">
                                <tr>
                                  <th className="px-3 py-1.5 font-medium">Time</th>
                                  <th className="px-3 py-1.5 font-medium">Type</th>
                                  <th className="px-3 py-1.5 font-medium">Name</th>
                                  <th className="px-3 py-1.5 font-medium">URL / item</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Duration</th>
                                  <th className="px-3 py-1.5 text-right font-medium">Value</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {i.events.map((e) => (
                                  <tr key={e.id}>
                                    <td className="whitespace-nowrap px-3 py-1.5 text-slate-600">{formatDateTime(e.timestamp)}</td>
                                    <td className="px-3 py-1.5 text-slate-700">{e.type}</td>
                                    <td className="px-3 py-1.5 text-slate-700" title={e.definitionId}>
                                      {e.definitionName ?? e.text ?? <span className="font-mono">{e.definitionId.slice(0, 8)}…</span>}
                                    </td>
                                    <td className="max-w-[24rem] truncate px-3 py-1.5 font-mono text-slate-500" title={e.url ?? e.itemId ?? ''}>
                                      {e.url ?? (e.itemId ? `${e.itemId}${e.itemLanguage ? ` (${e.itemLanguage})` : ''}` : '—')}
                                    </td>
                                    <td className="px-3 py-1.5 text-right text-slate-500">
                                      {e.durationSeconds != null ? formatDuration(e.durationSeconds * 1000) : '—'}
                                    </td>
                                    <td className="px-3 py-1.5 text-right text-slate-700">{formatNumber(e.engagementValue)}</td>
                                  </tr>
                                ))}
                                {i.events.length === 0 && (
                                  <tr>
                                    <td colSpan={6} className="px-3 py-2 text-slate-500">
                                      No events recorded.
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-4 text-slate-500">
                    {interactions.length ? 'No interactions match the filter.' : 'This contact has no interactions.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {truncated && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <TriangleAlert className="h-3.5 w-3.5 text-amber-500" /> More interactions exist than were loaded.
            </p>
            <Button size="sm" variant="outline" onClick={loadOlder} loading={loadingOlder}>
              {!loadingOlder && <History className="h-3.5 w-3.5" />} Load older interactions
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
