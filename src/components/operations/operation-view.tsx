'use client';

import { BookOpen, ChevronRight, CircleStop, Play, RotateCcw, Send, ShieldAlert, Braces } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { useConfirm } from '@/components/providers/confirm-provider';
import { useEnvironments } from '@/components/providers/environment-provider';
import { isRunActive, useSliceRuns } from '@/components/providers/slice-run-provider';
import { useTasks } from '@/components/providers/task-provider';
import { useToast } from '@/components/providers/toast-provider';
import { SliceRunCard } from '@/components/tasks/slice-run-card';
import { TaskCard } from '@/components/tasks/task-card';
import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/form';
import { Badge, Card, CardHeader, EmptyState, MethodBadge } from '@/components/ui/misc';
import { ProgressBar } from '@/components/ui/progress';
import { buildRequest, buildUrl, defaultValues, getCategory, getOperation, type ApiOperation, type FieldDef, type FormValues } from '@/lib/api-registry';
import { isContactDetails } from '@/lib/api-registry/categories/xdb-contact-tools';
import { ApiError } from '@/lib/client/api';
import { useExecute } from '@/lib/client/use-execute';
import { DEFAULT_SLICE_SETTINGS, sliceRanges, validateSliceSettings } from '@/lib/slicing';
import type { EnvironmentSummary, ExecuteResponse } from '@/lib/types';
import { cn, envColorClasses, formatDuration, formatNumber } from '@/lib/utils';
import { FieldInput } from './field-input';
import { ContactViewer } from './contact-viewer';
import { CopyButton, ResponseViewer } from './response-viewer';
import { SliceSettingsPanel, toSliceSettings, type SliceFormState } from './slice-settings';

const DEFAULT_SLICE_FORM: SliceFormState = {
  enabled: false,
  slices: String(DEFAULT_SLICE_SETTINGS.slices),
  rangeStart: String(DEFAULT_SLICE_SETTINGS.rangeStart),
  rangeEnd: String(DEFAULT_SLICE_SETTINGS.rangeEnd),
  pauseSeconds: String(DEFAULT_SLICE_SETTINGS.pauseSeconds),
  retries: String(DEFAULT_SLICE_SETTINGS.retries),
  reduceBatchOnRetry: DEFAULT_SLICE_SETTINGS.reduceBatchOnRetry,
  onFailure: DEFAULT_SLICE_SETTINGS.onFailure,
};

interface RunResult {
  response: ExecuteResponse;
  env: EnvironmentSummary;
  seq: number;
}

const rememberKey = (field: FieldDef) => `sitecore-apis:field:${field.name}`;

function rememberedValues(operation: ApiOperation): FormValues {
  const values: FormValues = {};
  for (const field of operation.fields) {
    const stored = field.remember ? localStorage.getItem(rememberKey(field)) : null;
    if (stored) values[field.name] = stored;
  }
  return values;
}

function rememberValues(operation: ApiOperation, values: FormValues) {
  for (const field of operation.fields) {
    const value = values[field.name];
    if (field.remember && typeof value === 'string' && value.trim()) localStorage.setItem(rememberKey(field), value.trim());
  }
}

function groupFields(fields: FieldDef[]): Array<{ name: string; fields: FieldDef[] }> {
  const groups: Array<{ name: string; fields: FieldDef[] }> = [];
  for (const field of fields) {
    const name = field.group ?? 'Parameters';
    let group = groups.find((g) => g.name === name);
    if (!group) groups.push((group = { name, fields: [] }));
    group.fields.push(field);
  }
  return groups;
}

export function OperationView({
  categoryId,
  operationId,
  initialValues,
}: {
  categoryId: string;
  operationId: string;
  initialValues?: FormValues;
}) {
  const category = getCategory(categoryId)!;
  const operation = getOperation(categoryId, operationId)!;
  const { activeEnvironment: env, isConnected, requestConnection, openEditor } = useEnvironments();
  const { tasks, trackTask } = useTasks();
  const { runs, createRun } = useSliceRuns();
  const execute = useExecute();
  const confirm = useConfirm();
  const toast = useToast();

  const [values, setValues] = useState<FormValues>(() => ({ ...defaultValues(operation), ...initialValues }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('');
  const [running, setRunning] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string>();
  const [sliceForm, setSliceForm] = useState<SliceFormState>(DEFAULT_SLICE_FORM);
  const [sliceErrors, setSliceErrors] = useState<Record<string, string>>({});
  const [startingRun, setStartingRun] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const slicing = operation.slicing;
  const sliceEnabled = Boolean(slicing && sliceForm.enabled);
  const sliceSettings = toSliceSettings(sliceForm);
  const sliceSettingsValid = Object.keys(validateSliceSettings(sliceSettings)).length === 0;
  const firstSlice = sliceEnabled && sliceSettingsValid ? sliceRanges(sliceSettings)[0] : undefined;
  const firstStart = firstSlice?.start;
  const firstEnd = firstSlice?.end;

  // With slicing on, validation and the preview use the first slice's range.
  const effectiveValues = useMemo<FormValues>(
    () =>
      slicing && firstStart !== undefined && firstEnd !== undefined
        ? { ...values, [slicing.startField]: String(firstStart), [slicing.endField]: String(firstEnd) }
        : values,
    [values, slicing, firstStart, firstEnd],
  );
  const operationRun = runs.find(
    (r) => r.envId === env?.id && r.categoryId === categoryId && r.operationId === operationId && (isRunActive(r) || Date.now() - new Date(r.updatedAt).getTime() < 10 * 60_000),
  );

  const built = useMemo(() => buildRequest(operation, effectiveValues), [operation, effectiveValues]);
  const previewUrl = env ? buildUrl(env.cmUrl, built.request) : built.request.path;
  const previewBody = rawMode ? rawText : built.request.body !== undefined ? JSON.stringify(built.request.body, null, 2) : undefined;
  const groups = useMemo(() => groupFields(operation.fields), [operation]);

  useEffect(() => {
    if (running === null) return;
    const timer = setInterval(() => setElapsed(Date.now() - running), 250);
    return () => clearInterval(timer);
  }, [running]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Applied after mount because localStorage is unavailable during server rendering.
  useEffect(() => {
    const remembered = rememberedValues(operation);
    for (const key of Object.keys(initialValues ?? {})) delete remembered[key];
    if (Object.keys(remembered).length) setValues((v) => ({ ...v, ...remembered }));
  }, [operation, initialValues]);

  const setValue = (name: string, value: string | boolean) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors(({ [name]: _removed, ...rest }) => rest);
  };

  const toggleRaw = () => {
    if (!rawMode) setRawText(JSON.stringify(built.request.body ?? {}, null, 2));
    setRawMode(!rawMode);
    setErrors(({ rawBody: _removed, ...rest }) => rest);
  };

  const reset = () => {
    setValues({ ...defaultValues(operation), ...rememberedValues(operation) });
    setErrors({});
    setRawMode(false);
    setResult(null);
    setError(undefined);
  };

  const submitSliced = async () => {
    if (!env || !slicing) return;
    const settings = toSliceSettings(sliceForm);
    const settingErrors = validateSliceSettings(settings);
    const { request, errors: fieldErrors } = buildRequest(operation, effectiveValues);
    setSliceErrors(settingErrors);
    setErrors(fieldErrors);
    if (Object.keys(settingErrors).length || Object.keys(fieldErrors).length) return;

    const ok = await confirm({
      title: `${operation.confirmation?.title.replace(/\?$/, '') ?? operation.name} in ${settings.slices} slices?`,
      message: operation.confirmation?.message ?? `This registers ${settings.slices} tasks, one after another.`,
      confirmLabel: `Start ${settings.slices} slices`,
      tone: operation.destructive ? 'danger' : 'default',
      requireText: operation.confirmation?.requireEnvironmentName ? env.name : undefined,
      details: (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex items-center gap-2">
            <span className={cn('h-2 w-2 rounded-full', envColorClasses[env.color]?.dot)} />
            <span className="font-medium">{env.name}</span>
          </div>
          <ul className="space-y-0.5 text-xs text-slate-600">
            <li>
              {settings.slices} slices over {slicing.startField}/{slicing.endField} {settings.rangeStart}–{settings.rangeEnd}
            </li>
            <li>
              {settings.pauseSeconds}s pause between slices · {settings.retries} retr{settings.retries === 1 ? 'y' : 'ies'} per slice
              {settings.reduceBatchOnRetry ? ' (batch size halved on retry)' : ''}
            </li>
            <li>On repeated failure: {settings.onFailure === 'stop' ? 'stop the run' : 'skip the slice and continue'}</li>
          </ul>
          <p className="text-xs text-slate-500">First slice request:</p>
          <pre className="max-h-40 overflow-auto rounded bg-white p-2 font-mono text-xs text-slate-700 ring-1 ring-slate-200">
            {JSON.stringify(request.body, null, 2)}
          </pre>
        </div>
      ),
    });
    if (!ok) return;

    setStartingRun(true);
    try {
      const run = await createRun(env, { categoryId, operationId, values, settings });
      if (run) {
        rememberValues(operation, values);
        toast({ tone: 'success', title: 'Sliced run started', description: 'It runs on the app server; progress is shown below and on the Tasks page.' });
      }
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
        setSliceErrors(err.fieldErrors);
      }
      setError(err instanceof Error ? err.message : 'Could not start the sliced run.');
    } finally {
      setStartingRun(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!env) return;
    setError(undefined);
    if (sliceEnabled) {
      await submitSliced();
      return;
    }

    const { request, errors: fieldErrors } = buildRequest(operation, values);
    let rawBody: unknown;
    if (rawMode) {
      try {
        rawBody = JSON.parse(rawText);
        if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) throw new Error();
      } catch {
        fieldErrors.rawBody = 'Enter a valid JSON object.';
      }
      // Body field errors don't apply when the raw body is used.
      for (const f of operation.fields) if ((f.location ?? 'body') === 'body') delete fieldErrors[f.name];
    }
    if (Object.keys(fieldErrors).length) {
      setErrors(fieldErrors);
      return;
    }

    if (operation.confirmation) {
      const body = rawMode ? rawBody : request.body;
      const ok = await confirm({
        title: operation.confirmation.title,
        message: operation.confirmation.message,
        confirmLabel: operation.confirmation.confirmLabel,
        tone: operation.destructive ? 'danger' : 'default',
        requireText: operation.confirmation.requireEnvironmentName ? env.name : undefined,
        details: (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
            <div className="flex items-center gap-2">
              <span className={cn('h-2 w-2 rounded-full', envColorClasses[env.color]?.dot)} />
              <span className="font-medium">{env.name}</span>
            </div>
            <p className="break-all font-mono text-xs text-slate-600">
              {request.method} {buildUrl(env.cmUrl, request)}
            </p>
            {body !== undefined && (
              <pre className="max-h-40 overflow-auto rounded bg-white p-2 font-mono text-xs text-slate-700 ring-1 ring-slate-200">
                {JSON.stringify(body, null, 2)}
              </pre>
            )}
          </div>
        ),
      });
      if (!ok) return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(Date.now());
    setElapsed(0);
    setResult(null);
    try {
      const response = await execute(env, { categoryId, operationId, values, rawBody, signal: controller.signal });
      if (!response) return;
      setResult({ response, env, seq: Date.now() });
      if (response.ok) rememberValues(operation, values);

      if (!response.ok) {
        toast({ tone: 'error', title: `${operation.name} failed`, description: `${response.status} ${response.statusText}` });
        return;
      }

      if (operation.result.kind === 'task') {
        const taskId = (response.body as Record<string, unknown> | null)?.[operation.result.taskIdProperty];
        if (typeof taskId === 'string') {
          trackTask({ taskId, envId: env.id, envName: env.name, categoryId, operationId, label: operation.name });
          toast({ tone: 'success', title: 'Task registered', description: 'Progress is tracked live below and on the Tasks page.' });
        }
      } else {
        toast({ tone: 'success', title: `${operation.name} completed`, description: formatDuration(response.durationMs) });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        toast({ tone: 'info', title: 'Stopped waiting for response', description: 'The request may still complete on the server.' });
      } else if (err instanceof ApiError) {
        if (err.fieldErrors) setErrors(err.fieldErrors);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Request failed.');
      }
    } finally {
      setRunning(null);
      abortRef.current = null;
    }
  };

  const busy = running !== null || startingRun;
  const responseBody = result?.response.body as Record<string, unknown> | null | undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <nav className="flex items-center gap-1 text-sm text-slate-500">
          <Link href={`/apis/${category.id}`} className="inline-flex items-center gap-1.5 hover:text-slate-800">
            <Icon name={category.icon} className="h-3.5 w-3.5" /> {category.name}
          </Link>
          <ChevronRight className="h-3.5 w-3.5" />
          <span className="text-slate-700">{operation.name}</span>
        </nav>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 text-2xl font-semibold text-slate-900">
              {operation.name}
              {operation.destructive && (
                <Badge tone="red">
                  <ShieldAlert className="h-3 w-3" /> Destructive
                </Badge>
              )}
            </h1>
            <p className="mt-1 max-w-2xl text-slate-600">{operation.summary}</p>
            {operation.description && <p className="mt-2 max-w-2xl text-sm text-slate-500">{operation.description}</p>}
          </div>
          {operation.docsUrl && (
            <a href={operation.docsUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 text-sm text-sky-700 hover:underline">
              <BookOpen className="h-4 w-4" /> Documentation
            </a>
          )}
        </div>
      </div>

      {!env ? (
        <EmptyState
          title="No environment configured"
          description="Add a Sitecore environment to start sending requests."
          action={<Button onClick={() => openEditor()}>Add environment</Button>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Form */}
          <form onSubmit={submit} className="space-y-6 lg:col-span-3" noValidate>
            <Card>
              <CardHeader
                title="Parameters"
                description={operation.fields.length ? undefined : 'This request has no parameters.'}
                actions={
                  <Button size="sm" variant="ghost" onClick={reset} disabled={busy}>
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </Button>
                }
              />
              <div className="space-y-6 px-5 py-5">
                {error && <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700">{error}</div>}
                {groups.map((group) => (
                  <fieldset key={group.name} className="space-y-4">
                    {groups.length > 1 && <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{group.name}</legend>}
                    <div className="grid gap-4 sm:grid-cols-2">
                      {group.fields.map((field) => (
                        <div key={field.name} className={cn((field.type === 'string-list' || field.type === 'textarea' || field.type === 'guid' || field.name === 'Conditions') && 'sm:col-span-2')}>
                          <FieldInput
                            field={field}
                            value={sliceEnabled && slicing && (field.name === slicing.startField || field.name === slicing.endField) ? effectiveValues[field.name] : values[field.name]}
                            error={errors[field.name]}
                            onChange={(v) => setValue(field.name, v)}
                            disabled={
                              busy ||
                              (rawMode && (field.location ?? 'body') === 'body') ||
                              (sliceEnabled && !!slicing && (field.name === slicing.startField || field.name === slicing.endField))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </fieldset>
                ))}

                {rawMode && (
                  <Field label="Request body (JSON)" htmlFor="raw-body" error={errors.rawBody} help="The raw body is sent instead of the form values above.">
                    <Textarea id="raw-body" rows={12} className="font-mono text-xs" value={rawText} onChange={(e) => setRawText(e.target.value)} invalid={!!errors.rawBody} spellCheck={false} disabled={busy} />
                  </Field>
                )}
              </div>
            </Card>

            {slicing && !rawMode && (
              <SliceSettingsPanel
                form={sliceForm}
                onChange={(next) => {
                  setSliceForm(next);
                  setSliceErrors({});
                }}
                errors={sliceErrors}
                disabled={busy}
              />
            )}

            {/* Target + submit */}
            <div className={cn('flex flex-wrap items-center gap-3 rounded-xl border px-5 py-4', operation.destructive ? 'border-brand-200 bg-brand-50/50' : 'border-slate-200 bg-white')}>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500">Target environment</p>
                <p className="flex items-center gap-2 font-medium text-slate-900">
                  <span className={cn('h-2 w-2 rounded-full', envColorClasses[env.color]?.dot)} />
                  {env.name}
                  {!isConnected(env) && (
                    <button type="button" onClick={() => requestConnection(env)} className="text-xs font-normal text-sky-700 hover:underline">
                      Sign in
                    </button>
                  )}
                </p>
              </div>
              {operation.allowRawBody && !sliceEnabled && (
                <Button variant="outline" onClick={toggleRaw} disabled={busy}>
                  <Braces className="h-4 w-4" /> {rawMode ? 'Use form' : 'Edit JSON'}
                </Button>
              )}
              <Button type="submit" variant={operation.destructive ? 'danger' : 'primary'} loading={busy} size="lg">
                {!busy && (operation.method === 'GET' ? <Play className="h-4 w-4" /> : <Send className="h-4 w-4" />)}
                {busy ? (startingRun ? 'Starting…' : 'Running…') : sliceEnabled ? `Start ${sliceForm.slices || '?'} slices` : operation.confirmation?.confirmLabel ?? operation.name}
              </Button>
            </div>
          </form>

          {/* Preview + results */}
          <div className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader
                title={firstSlice ? `Request preview (slice 1 of ${sliceSettings.slices})` : 'Request preview'}
                actions={<CopyButton text={`${operation.method} ${previewUrl}${previewBody ? `\n\n${previewBody}` : ''}`} />}
              />
              <div className="space-y-3 px-5 py-4">
                <div className="flex items-start gap-2">
                  <MethodBadge method={operation.method} />
                  <code className="break-all text-xs text-slate-700">{previewUrl}</code>
                </div>
                {previewBody !== undefined && (
                  <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">{previewBody}</pre>
                )}
                {Object.keys(built.errors).length > 0 && !rawMode && <p className="text-xs text-amber-700">Some fields are incomplete or invalid.</p>}
              </div>
            </Card>

            {busy && (
              <Card className="px-5 py-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-800">{operation.longRunning ? 'Waiting for Sitecore…' : 'Sending request…'}</p>
                  <span className="font-mono text-xs text-slate-500">{formatDuration(elapsed)}</span>
                </div>
                <ProgressBar className="mt-3" value={null} label="Request in progress" />
                {operation.longRunning && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-500">Estimates scan the collection database and may take several minutes.</p>
                    <Button size="sm" variant="ghost" onClick={() => abortRef.current?.abort()}>
                      <CircleStop className="h-3.5 w-3.5" /> Stop waiting
                    </Button>
                  </div>
                )}
              </Card>
            )}

            {operationRun && (
              <div className="space-y-2">
                <SliceRunCard run={operationRun} compact />
                <Link href="/tasks" className="block text-right text-xs text-sky-700 hover:underline">
                  View all slices on the Tasks page
                </Link>
              </div>
            )}

            {result && <ResultSummary result={result} categoryId={categoryId} operationId={operationId} responseBody={responseBody} tasks={tasks} onTrack={trackTask} />}
          </div>
        </div>
      )}

      {result && operation.result.kind === 'contact' && result.response.ok && isContactDetails(result.response.body) && (
        <ContactViewer
          key={`${result.response.body.contactId}-${result.seq}`}
          env={result.env}
          initial={result.response.body}
          limit={typeof values.limit === 'string' ? values.limit : undefined}
        />
      )}

      {result && <ResponseViewer response={result.response} />}
    </div>
  );
}

function ResultSummary({
  result,
  categoryId,
  operationId,
  responseBody,
  tasks,
  onTrack,
}: {
  result: RunResult;
  categoryId: string;
  operationId: string;
  responseBody: Record<string, unknown> | null | undefined;
  tasks: ReturnType<typeof useTasks>['tasks'];
  onTrack: ReturnType<typeof useTasks>['trackTask'];
}) {
  const category = getCategory(categoryId)!;
  const operation = getOperation(categoryId, operationId)!;

  if (operation.result.kind === 'contact') {
    const body = result.response.body;
    if (result.response.ok && isContactDetails(body)) {
      return (
        <Card className="px-5 py-4">
          <p className="text-sm text-slate-500">{body.isKnown ? 'Known contact' : 'Anonymous contact'}</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">
            {formatNumber(body.interactionsReturned)}
            {body.interactionsTruncated ? '+' : ''} <span className="text-base font-normal text-slate-500">interactions</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Details below.</p>
        </Card>
      );
    }
    if (result.response.status === 404) {
      // Only the module's own 404 has a lowercase "message"; Web API/Sitecore 404s mean the route didn't resolve.
      const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
      const fromModule = typeof b.message === 'string';
      const detail = typeof b.MessageDetail === 'string' ? b.MessageDetail : typeof b.Message === 'string' ? b.Message : undefined;
      return (
        <Card className="border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
          {fromModule
            ? `Contact not found on ${result.env.name}. It may have been deleted or merged.`
            : `The contact endpoint did not resolve on ${result.env.name}. Check the module's route registration and deployment.`}
          {!fromModule && detail && <p className="mt-2 font-mono text-xs">{detail}</p>}
        </Card>
      );
    }
  }

  if (!result.response.ok) return null;

  if (operation.result.kind === 'count') {
    const count = responseBody?.[operation.result.countProperty];
    return (
      <Card className="px-5 py-5">
        <p className="text-sm text-slate-500">{operation.result.label}</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-slate-900">{typeof count === 'number' ? formatNumber(count) : '—'}</p>
        <p className="mt-1 text-xs text-slate-500">on {result.env.name}</p>
      </Card>
    );
  }

  if (operation.result.kind === 'task') {
    const taskId = responseBody?.[operation.result.taskIdProperty];
    const task = tasks.find((t) => t.taskId === taskId);
    return task ? <TaskCard task={task} compact /> : null;
  }

  if (operation.result.kind === 'task-progress' && category.taskMonitor) {
    const taskId = typeof responseBody?.Id === 'string' ? responseBody.Id : undefined;
    const tracked = tasks.find((t) => t.taskId === taskId);
    if (tracked) return <TaskCard task={tracked} compact />;
    const progress = category.taskMonitor.parseProgress(responseBody);
    const percent = progress.state === 'completed' ? 100 : progress.total ? ((progress.processed ?? 0) / progress.total) * 100 : null;
    return (
      <Card className="space-y-3 px-5 py-4">
        <div className="flex items-center justify-between">
          <p className="font-medium text-slate-900">{progress.statusLabel}</p>
          <span className="text-xs text-slate-500">
            {formatNumber(progress.processed)} / {progress.total ? formatNumber(progress.total) : '?'}
          </span>
        </div>
        <ProgressBar value={percent} animated={progress.state === 'running' || progress.state === 'pending'} />
        {taskId && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              onTrack({ taskId, envId: result.env.id, envName: result.env.name, categoryId, operationId, label: progress.description || `Task ${taskId.slice(0, 8)}` })
            }
          >
            Track this task live
          </Button>
        )}
      </Card>
    );
  }

  return null;
}
