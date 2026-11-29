import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { buildRequest, getCategory, getOperation, type ApiOperation, type FormValues, type TaskMonitorSpec } from '@/lib/api-registry';
import { sliceRanges, validateSliceSettings } from '@/lib/slicing';
import type { CreateSliceRunInput, ExecuteResponse, SliceRun, SliceRunAction, SliceState } from '@/lib/types';
import { AuthFailedError, AuthRequiredError, getAccessToken } from './auth';
import { dataDir } from './crypto';
import { executeOperation, NotFoundError } from './executor';
import { getEnvironment, ValidationError, type StoredEnvironment } from './store';

const TICK_MS = 2000;
const MIN_POLL_MS = 5000;
const ACTIVE = new Set(['running', 'paused']);

interface RunnerState {
  runs: SliceRun[];
  loaded?: Promise<void>;
  timer?: ReturnType<typeof setInterval>;
  busy: boolean;
  dirty: boolean;
  saveChain: Promise<void>;
  lastPoll: Map<string, number>;
}

// Shared across route bundles and hot reloads in the same server process.
const globalRunner = globalThis as unknown as { __sliceRunner?: RunnerState };
const state = (globalRunner.__sliceRunner ??= {
  runs: [],
  busy: false,
  dirty: false,
  saveChain: Promise.resolve(),
  lastPoll: new Map(),
});

export class ConflictError extends Error {}

const filePath = () => path.join(dataDir(), 'slice-runs.json');

function load(): Promise<void> {
  state.loaded ??= (async () => {
    try {
      state.runs = JSON.parse(await fs.readFile(filePath(), 'utf8')) as SliceRun[];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  })();
  return state.loaded;
}

function save(): Promise<void> {
  if (!state.dirty) return state.saveChain;
  state.dirty = false;
  const snapshot = JSON.stringify(state.runs, null, 2);
  state.saveChain = state.saveChain.then(async () => {
    await fs.mkdir(dataDir(), { recursive: true });
    const tmp = `${filePath()}.${process.pid}.tmp`;
    await fs.writeFile(tmp, snapshot, { mode: 0o600 });
    await fs.rename(tmp, filePath());
  }).catch((err) => console.error('[slice-runner] save failed', err));
  return state.saveChain;
}

function touch(run: SliceRun) {
  run.updatedAt = new Date().toISOString();
  state.dirty = true;
}

export function startSliceRunner(): void {
  if (state.timer) return;
  state.timer = setInterval(() => void tick(), TICK_MS);
  state.timer.unref?.();
}

async function tick() {
  if (state.busy) return;
  state.busy = true;
  try {
    await load();
    for (const run of state.runs) {
      if (ACTIVE.has(run.status)) await advance(run);
    }
    await save();
  } catch (err) {
    console.error('[slice-runner]', err);
  } finally {
    state.busy = false;
  }
}

// ---------- Run state transitions ----------

function finish(run: SliceRun, status: SliceRun['status'], message?: string) {
  run.status = status;
  run.message = message;
  run.finishedAt = new Date().toISOString();
  run.nextActionAt = undefined;
  state.lastPoll.delete(run.id);
  touch(run);
}

function nextSlice(run: SliceRun) {
  run.currentIndex += 1;
  run.nextActionAt = Date.now() + run.settings.pauseSeconds * 1000;
  if (run.currentIndex >= run.slices.length) {
    const failed = run.slices.filter((s) => s.status === 'failed').length;
    finish(run, 'completed', failed ? `${failed} slice${failed > 1 ? 's' : ''} failed and ${failed > 1 ? 'were' : 'was'} skipped.` : undefined);
  }
  touch(run);
}

function failSlice(run: SliceRun, slice: SliceState, operation: ApiOperation, message: string) {
  slice.error = message;
  slice.taskId = undefined;
  state.lastPoll.delete(run.id);

  if (slice.attempts <= run.settings.retries) {
    slice.status = 'waiting';
    if (run.settings.reduceBatchOnRetry && operation.slicing?.batchSizeField) {
      slice.batchSize = Math.max(1, Math.floor(currentBatchSize(run, slice, operation) / 2));
    }
    run.nextActionAt = Date.now() + run.settings.pauseSeconds * 1000;
  } else if (run.settings.onFailure === 'skip') {
    slice.status = 'failed';
    slice.finishedAt = new Date().toISOString();
    nextSlice(run);
  } else {
    slice.status = 'failed';
    slice.finishedAt = new Date().toISOString();
    finish(run, 'failed', `Slice ${slice.index + 1} failed after ${slice.attempts} attempt${slice.attempts > 1 ? 's' : ''}: ${message}`);
  }
  touch(run);
}

function currentBatchSize(run: SliceRun, slice: SliceState, operation: ApiOperation): number {
  if (slice.batchSize) return slice.batchSize;
  const field = operation.slicing?.batchSizeField;
  const parsed = field ? Number(run.values[field]) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 100;
}

function sliceValues(run: SliceRun, slice: SliceState, operation: ApiOperation): FormValues {
  const spec = operation.slicing!;
  const values: FormValues = { ...run.values, [spec.startField]: String(slice.start), [spec.endField]: String(slice.end) };
  if (spec.batchSizeField && slice.batchSize) values[spec.batchSizeField] = String(slice.batchSize);
  return values;
}

function upstreamMessage(res: ExecuteResponse): string {
  const body = res.body as Record<string, unknown> | null;
  const detail = body && typeof body === 'object' ? (body.ExceptionMessage ?? body.Message ?? body.error) : undefined;
  return typeof detail === 'string' ? `${res.status}: ${detail}` : `${res.status} ${res.statusText}`;
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : 'Unknown error.');

/** Returns an error description, or undefined on success. */
async function cancelSitecoreTask(run: SliceRun, env: StoredEnvironment, taskId: string): Promise<string | undefined> {
  const monitor = getCategory(run.categoryId)?.taskMonitor;
  if (!monitor?.cancelOperationId) return 'no cancel operation is defined';
  try {
    const res = await executeOperation(env, {
      categoryId: run.categoryId,
      operationId: monitor.cancelOperationId,
      values: { [monitor.taskIdField]: taskId },
    });
    return res.ok ? undefined : upstreamMessage(res);
  } catch (err) {
    return errorMessage(err);
  }
}

// ---------- Advancing a run ----------

async function advance(run: SliceRun) {
  const slice = run.slices[run.currentIndex];
  if (!slice) {
    finish(run, 'completed');
    return;
  }
  const env = await getEnvironment(run.envId);
  if (!env) {
    finish(run, 'failed', 'The environment no longer exists.');
    return;
  }
  const operation = getOperation(run.categoryId, run.operationId);
  const monitor = getCategory(run.categoryId)?.taskMonitor;
  if (!operation?.slicing || operation.result.kind !== 'task' || !monitor) {
    finish(run, 'failed', 'This operation can no longer be run in slices.');
    return;
  }

  if (slice.status === 'running' && slice.taskId) {
    await pollSlice(run, slice, env, operation, monitor);
  } else if (slice.status === 'waiting' && run.status === 'running' && (run.nextActionAt ?? 0) <= Date.now()) {
    await registerSlice(run, slice, env, operation);
  }
}

async function registerSlice(run: SliceRun, slice: SliceState, env: StoredEnvironment, operation: ApiOperation) {
  slice.attempts += 1;
  slice.startedAt = new Date().toISOString();
  slice.progress = undefined;
  touch(run);
  try {
    const res = await executeOperation(env, { categoryId: run.categoryId, operationId: run.operationId, values: sliceValues(run, slice, operation) });
    const property = operation.result.kind === 'task' ? operation.result.taskIdProperty : 'TaskId';
    const taskId = res.ok ? (res.body as Record<string, unknown> | null)?.[property] : undefined;
    if (typeof taskId === 'string') {
      if (run.status === 'canceled') {
        // Canceled while this registration was in flight; stop the task we just created.
        await cancelSitecoreTask(run, env, taskId);
        slice.status = 'canceled';
        slice.taskId = taskId;
        slice.finishedAt = new Date().toISOString();
        touch(run);
        return;
      }
      slice.status = 'running';
      slice.taskId = taskId;
      slice.error = undefined;
      run.message = undefined;
      touch(run);
    } else {
      failSlice(run, slice, operation, res.ok ? 'No task ID was returned.' : upstreamMessage(res));
    }
  } catch (err) {
    if (err instanceof AuthRequiredError || err instanceof AuthFailedError) {
      slice.attempts -= 1;
      run.status = 'paused';
      run.message = `${err.message} Sign in to the environment, then resume.`;
      touch(run);
      return;
    }
    failSlice(run, slice, operation, errorMessage(err));
  }
}

async function pollSlice(run: SliceRun, slice: SliceState, env: StoredEnvironment, operation: ApiOperation, monitor: TaskMonitorSpec) {
  const last = state.lastPoll.get(run.id) ?? 0;
  if (Date.now() - last < Math.max(monitor.pollIntervalMs, MIN_POLL_MS)) return;
  state.lastPoll.set(run.id, Date.now());

  try {
    const res = await executeOperation(env, {
      categoryId: run.categoryId,
      operationId: monitor.progressOperationId,
      values: { [monitor.taskIdField]: slice.taskId! },
    });
    if (!res.ok) {
      slice.error = `Progress check failed: ${upstreamMessage(res)}`;
      touch(run);
      return;
    }
    const progress = monitor.parseProgress(res.body);
    slice.progress = progress;
    slice.error = undefined;
    if (run.message?.startsWith('Sign in')) run.message = undefined;
    touch(run);

    if (progress.state === 'completed') {
      slice.status = 'completed';
      slice.finishedAt = new Date().toISOString();
      state.lastPoll.delete(run.id);
      nextSlice(run);
    } else if (progress.state === 'failed' || progress.state === 'expired' || progress.state === 'canceled') {
      failSlice(run, slice, operation, `Sitecore task ${progress.statusLabel.toLowerCase()}${progress.description ? `: ${progress.description}` : ''}.`);
    }
  } catch (err) {
    run.message =
      err instanceof AuthRequiredError || err instanceof AuthFailedError
        ? 'Sign in to the environment so progress can be checked.'
        : `Progress check failed: ${errorMessage(err)}`;
    touch(run);
  }
}

// ---------- Public API ----------

export async function listRuns(): Promise<SliceRun[]> {
  await load();
  return [...state.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getRun(id: string): Promise<SliceRun | undefined> {
  await load();
  return state.runs.find((r) => r.id === id);
}

export async function createRun(input: CreateSliceRunInput): Promise<SliceRun> {
  await load();
  const env = await getEnvironment(input.envId);
  if (!env) throw new NotFoundError('Environment not found.');
  const operation = getOperation(input.categoryId, input.operationId);
  if (!operation?.slicing || operation.result.kind !== 'task' || !getCategory(input.categoryId)?.taskMonitor) {
    throw new NotFoundError('This operation cannot be run in slices.');
  }

  const settingErrors = validateSliceSettings(input.settings);
  if (Object.keys(settingErrors).length) throw new ValidationError(settingErrors);

  const ranges = sliceRanges(input.settings);
  const values = input.values ?? {};
  for (const range of ranges) {
    const probe = { ...values, [operation.slicing.startField]: String(range.start), [operation.slicing.endField]: String(range.end) };
    const { errors } = buildRequest(operation, probe);
    if (Object.keys(errors).length) throw new ValidationError(errors);
  }

  if (state.runs.some((r) => r.envId === env.id && ACTIVE.has(r.status))) {
    throw new ConflictError('Another sliced run is already active for this environment. Pause or cancel it first.');
  }

  // Fail fast (prompting sign-in) rather than pausing the run on its first slice.
  await getAccessToken(env);

  const now = new Date().toISOString();
  const run: SliceRun = {
    id: randomUUID(),
    envId: env.id,
    envName: env.name,
    categoryId: input.categoryId,
    operationId: input.operationId,
    label: operation.name,
    values,
    settings: input.settings,
    status: 'running',
    currentIndex: 0,
    createdAt: now,
    updatedAt: now,
    slices: ranges.map((r, index) => ({ index, start: r.start, end: r.end, status: 'waiting', attempts: 0 })),
  };
  state.runs.push(run);
  state.dirty = true;
  await save();
  startSliceRunner();
  void tick();
  return run;
}

export async function applyAction(id: string, action: SliceRunAction): Promise<SliceRun | undefined> {
  await load();
  const run = state.runs.find((r) => r.id === id);
  if (!run) return undefined;

  if (action === 'pause') {
    if (run.status !== 'running') throw new ConflictError('Only running runs can be paused.');
    run.status = 'paused';
    run.message = 'Paused. The current slice finishes, but no new slices start.';
  } else if (action === 'resume') {
    if (run.status !== 'paused' && run.status !== 'failed') throw new ConflictError('Only paused or failed runs can be resumed.');
    const slice = run.slices[run.currentIndex];
    if (run.status === 'failed' && slice?.status === 'failed') {
      slice.status = 'waiting';
      slice.attempts = 0;
      slice.error = undefined;
      slice.finishedAt = undefined;
    }
    run.status = 'running';
    run.message = undefined;
    run.finishedAt = undefined;
    run.nextActionAt = Date.now();
  } else if (action === 'cancel') {
    if (!ACTIVE.has(run.status)) throw new ConflictError('Only active runs can be canceled.');
    const slice = run.slices[run.currentIndex];
    let message = 'Canceled.';
    if (slice?.status === 'running' && slice.taskId) {
      const env = await getEnvironment(run.envId);
      const error = env ? await cancelSitecoreTask(run, env, slice.taskId) : 'environment not found';
      message = error
        ? `Canceled, but the Sitecore task could not be canceled (${error}). It may still be running.`
        : 'Canceled. Sitecore stops the current task after its in-progress batch.';
      slice.status = 'canceled';
      slice.finishedAt = new Date().toISOString();
    }
    finish(run, 'canceled', message);
  }

  touch(run);
  await save();
  startSliceRunner();
  return run;
}

export async function deleteRun(id: string): Promise<boolean> {
  await load();
  const run = state.runs.find((r) => r.id === id);
  if (!run) return false;
  if (ACTIVE.has(run.status)) throw new ConflictError('Cancel the run before removing it.');
  state.runs = state.runs.filter((r) => r.id !== id);
  state.dirty = true;
  await save();
  return true;
}
