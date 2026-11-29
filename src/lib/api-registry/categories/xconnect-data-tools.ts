import { appConfig } from '@/lib/config';
import type { ApiCategory, ApiOperation, BuiltRequest, FieldDef, FieldOption, TaskProgress, TaskState } from '../types';

const DOCS = 'https://doc.sitecore.com/xp/en/developers/105/sitecore-experience-platform';
const BASE = '/sitecore/api/datatools';

// ---------- Shared field definitions ----------

const batchSize = (subject: string): FieldDef => ({
  name: 'BatchSize',
  label: 'Batch size',
  type: 'integer',
  required: true,
  defaultValue: '100',
  min: 1,
  group: 'Processing',
  help: `Amount of ${subject} extracted from the collection database per cursor read. Keep this small to limit load and allow faster cancellation.`,
});

const splitItemCount = (subject: string): FieldDef => ({
  name: 'DefaultSplitItemCount',
  label: 'Default split item count',
  type: 'integer',
  required: true,
  defaultValue: '100',
  min: 1,
  group: 'Processing',
  help: `Controls how the ${subject} data extraction cursor is split.`,
});

const expiresAfterHours: FieldDef = {
  name: 'ExpiresAfterHours',
  label: 'Expires after (hours)',
  type: 'integer',
  required: true,
  defaultValue: '24',
  min: 1,
  group: 'Processing',
  help: 'How long the task is kept after it reaches a final state (completed or failed).',
};

const cutoffDays: FieldDef = {
  name: 'CutoffDays',
  label: 'Cutoff days',
  type: 'integer',
  emptyBehavior: 'omit',
  min: 0,
  max: 2147483647,
  placeholder: 'e.g. 365',
  group: 'Filters',
  help: 'Only contacts whose last activity (LastModified) is at least this many days ago.',
};

const startedDaysCutoff: FieldDef = {
  name: 'StartedDaysCutoff',
  label: 'Started days cutoff',
  type: 'integer',
  emptyBehavior: 'omit',
  min: 0,
  placeholder: 'e.g. 180',
  group: 'Filters',
  help: 'Only interactions that started at least this many days ago. Must respect the processing engine minimum (180 days by default).',
};

// Configured via NEXT_PUBLIC_PURGE_MIN_DAYS to match sc.XConnect.DataPurge.Validation.xml (Sitecore default 180).
const PURGE_MIN_DAYS = appConfig.purgeMinDays;
const purgeMinimumHelp = `Minimum ${PURGE_MIN_DAYS}, enforced by the Cortex Processing Engine (sc.XConnect.DataPurge.Validation.xml).`;

const estimateCutoffDays: FieldDef = { ...cutoffDays, defaultValue: String(PURGE_MIN_DAYS) };
const estimateStartedDaysCutoff: FieldDef = { ...startedDaysCutoff, defaultValue: String(PURGE_MIN_DAYS) };

const purgeCutoffDays: FieldDef = {
  ...cutoffDays,
  required: true,
  min: PURGE_MIN_DAYS,
  defaultValue: String(PURGE_MIN_DAYS),
  placeholder: String(PURGE_MIN_DAYS),
  help: `Only contacts whose last activity (LastModified) is at least this many days ago. ${purgeMinimumHelp}`,
};

const purgeStartedDaysCutoff: FieldDef = {
  ...startedDaysCutoff,
  required: true,
  min: PURGE_MIN_DAYS,
  defaultValue: String(PURGE_MIN_DAYS),
  placeholder: String(PURGE_MIN_DAYS),
  help: `Only interactions that started at least this many days ago. ${purgeMinimumHelp}`,
};

const percentile = (which: 'Start' | 'End', subject: string): FieldDef => ({
  name: `${which}Percentile`,
  label: `${which} percentile`,
  type: 'number',
  required: true,
  emptyBehavior: 'null',
  defaultValue: which === 'Start' ? '0' : '1',
  min: 0,
  max: 1,
  step: 0.01,
  placeholder: which === 'Start' ? '0' : '1',
  group: 'Sampling range',
  help: `${which} of the sampling range (0 – 1). Use narrow ranges to process ${subject} in smaller slices.`,
});

const contactConditionOptions: FieldOption[] = [
  {
    label: 'Anonymous contacts',
    value: 'AnonymousCondition',
    description: 'Built-in. Only contacts without a known identifier.',
  },
];

const conditions = (subject: string, options: FieldOption[] = []): FieldDef => ({
  name: 'Conditions',
  label: 'Conditions',
  type: 'multi-select',
  options,
  allowCustom: true,
  serialize: 'csv',
  emptyBehavior: 'empty-string',
  maxLength: 2018,
  placeholder: 'Custom condition key',
  group: 'Filters',
  help: `All selected conditions must pass (AND) for ${subject} to be purged. Custom keys must be registered in the Cortex Processing Engine.`,
});

const listField = (name: string, label: string, help: string): FieldDef => ({
  name,
  label,
  type: 'string-list',
  emptyBehavior: 'empty-array',
  maxItems: 20,
  maxItemLength: 100,
  placeholder: 'Names or GUIDs, separated by commas or spaces',
  group: 'Event & channel filters',
  help,
});

const storageProfile: FieldDef = {
  name: 'StorageProfile',
  label: 'Storage profile',
  type: 'text',
  required: true,
  remember: true,
  placeholder: 'e.g. NetworkFolder',
  group: 'Destination',
  help: 'Name of a storage profile configured for the Data Export Tool (sc.XConnect.DataTools.Workers.xml on the processing roles).',
};

const taskId: FieldDef = {
  name: 'taskId',
  label: 'Task ID',
  type: 'guid',
  location: 'path',
  required: true,
  placeholder: '049cd8b3-b120-4949-a42f-cdc2fe4f3086',
};

function percentileRange(request: BuiltRequest): Record<string, string> {
  const start = request.body?.StartPercentile;
  const end = request.body?.EndPercentile;
  if (typeof start === 'number' && typeof end === 'number' && start > end) {
    return { EndPercentile: 'End percentile must be greater than or equal to start percentile.' };
  }
  return {};
}

// ---------- Operations ----------

const operations: ApiOperation[] = [
  {
    id: 'estimate-contacts',
    name: 'Estimate contacts',
    summary: 'Count the contacts that match the given filters before purging.',
    method: 'POST',
    path: `${BASE}/estimate/contacts`,
    target: 'cm',
    fields: [estimateCutoffDays, percentile('Start', 'contacts'), percentile('End', 'contacts')],
    result: { kind: 'count', countProperty: 'TotalCount', label: 'Matching contacts' },
    longRunning: true,
    timeoutMs: 15 * 60_000,
    validate: percentileRange,
    docsUrl: `${DOCS}/register-an-estimate-contacts-api-task.html`,
    tags: ['estimate', 'contacts'],
  },
  {
    id: 'estimate-interactions',
    name: 'Estimate interactions',
    summary: 'Count the interactions that match the given filters before purging.',
    method: 'POST',
    path: `${BASE}/estimate/interactions`,
    target: 'cm',
    fields: [estimateStartedDaysCutoff, percentile('Start', 'interactions'), percentile('End', 'interactions')],
    result: { kind: 'count', countProperty: 'TotalCount', label: 'Matching interactions' },
    longRunning: true,
    timeoutMs: 15 * 60_000,
    validate: percentileRange,
    docsUrl: `${DOCS}/register-an-estimate-interactions-api-task.html`,
    tags: ['estimate', 'interactions'],
  },
  {
    id: 'purge-contacts',
    name: 'Purge contacts',
    summary: 'Register a task that permanently removes contacts matching the filters.',
    method: 'POST',
    path: `${BASE}/purge/tasks/contacts`,
    target: 'cm',
    fields: [
      purgeCutoffDays,
      conditions('a contact', contactConditionOptions),
      percentile('Start', 'contacts'),
      percentile('End', 'contacts'),
      batchSize('contacts'),
      splitItemCount('contact'),
      expiresAfterHours,
    ],
    result: { kind: 'task', taskIdProperty: 'TaskId' },
    destructive: true,
    confirmation: {
      title: 'Purge contacts?',
      message:
        'This registers a purge task that permanently deletes matching contacts from the collection database. Deleted data cannot be recovered, even if the task is canceled later.',
      confirmLabel: 'Register purge task',
      requireEnvironmentName: true,
    },
    validate: percentileRange,
    docsUrl: `${DOCS}/register-a-purge-contacts-api-task.html`,
    tags: ['purge', 'contacts'],
    slicing: { startField: 'StartPercentile', endField: 'EndPercentile', batchSizeField: 'BatchSize' },
  },
  {
    id: 'purge-interactions',
    name: 'Purge interactions',
    summary: 'Register a task that permanently removes interactions matching the filters.',
    method: 'POST',
    path: `${BASE}/purge/tasks/interactions`,
    target: 'cm',
    fields: [
      purgeStartedDaysCutoff,
      conditions('an interaction'),
      percentile('Start', 'interactions'),
      percentile('End', 'interactions'),
      listField('DeleteIfHasEvents', 'Delete if has events', 'Purge interactions that contain at least one of these events (max 20).'),
      listField('SkipIfHasEvents', 'Skip if has events', 'Keep interactions that contain at least one of these events (max 20).'),
      listField('DeleteIfHasChannels', 'Delete if has channels', 'Purge interactions from at least one of these channels (max 20).'),
      listField('SkipIfHasChannels', 'Skip if has channels', 'Keep interactions from at least one of these channels (max 20).'),
      batchSize('interactions'),
      splitItemCount('interaction'),
      expiresAfterHours,
    ],
    result: { kind: 'task', taskIdProperty: 'TaskId' },
    destructive: true,
    confirmation: {
      title: 'Purge interactions?',
      message:
        'This registers a purge task that permanently deletes matching interactions from the collection database. Deleted data cannot be recovered, even if the task is canceled later.',
      confirmLabel: 'Register purge task',
      requireEnvironmentName: true,
    },
    validate: percentileRange,
    docsUrl: `${DOCS}/register-a-purge-interactions-api-task.html`,
    tags: ['purge', 'interactions'],
    slicing: { startField: 'StartPercentile', endField: 'EndPercentile', batchSizeField: 'BatchSize' },
  },
  {
    id: 'export-contacts',
    name: 'Export contacts',
    summary: 'Register a task that exports contacts (with all facets) to the configured storage.',
    description:
      'Exports are written to the selected storage profile. Use "Edit JSON" to add any additional parameters your installation requires.',
    method: 'POST',
    path: `${BASE}/export/tasks/contacts`,
    target: 'cm',
    fields: [
      storageProfile,
      cutoffDays,
      percentile('Start', 'contacts'),
      percentile('End', 'contacts'),
      batchSize('contacts'),
      splitItemCount('contact'),
      expiresAfterHours,
    ],
    result: { kind: 'task', taskIdProperty: 'TaskId' },
    allowRawBody: true,
    validate: percentileRange,
    docsUrl: `${DOCS}/register-a-contact-data-export-task.html`,
    tags: ['export', 'contacts'],
  },
  {
    id: 'export-interactions',
    name: 'Export interactions',
    summary: 'Register a task that exports interactions (with all facets) to the configured storage.',
    description:
      'Exports are written to the selected storage profile. Use "Edit JSON" to add any additional parameters your installation requires.',
    method: 'POST',
    path: `${BASE}/export/tasks/interactions`,
    target: 'cm',
    fields: [
      storageProfile,
      startedDaysCutoff,
      percentile('Start', 'interactions'),
      percentile('End', 'interactions'),
      batchSize('interactions'),
      splitItemCount('interaction'),
      expiresAfterHours,
    ],
    result: { kind: 'task', taskIdProperty: 'TaskId' },
    allowRawBody: true,
    validate: percentileRange,
    docsUrl: `${DOCS}/register-an-interaction-data-export-task.html`,
    tags: ['export', 'interactions'],
  },
  {
    id: 'task-progress',
    name: 'Task progress',
    summary: 'Get the status and progress of a registered task.',
    method: 'GET',
    path: `${BASE}/tasks/{taskId}/progress`,
    target: 'cm',
    fields: [taskId],
    result: { kind: 'task-progress' },
    docsUrl: `${DOCS}/monitor-the-progress-of-a-task.html`,
    tags: ['tasks'],
  },
  {
    id: 'task-cancel',
    name: 'Cancel task',
    summary: 'Request cancellation of a running task.',
    description:
      'Cancellation is not immediate: the in-progress batch completes first. Items already processed (e.g. purged) stay processed.',
    method: 'PUT',
    path: `${BASE}/tasks/{taskId}/cancel`,
    target: 'cm',
    fields: [taskId],
    result: { kind: 'json' },
    destructive: true,
    confirmation: {
      title: 'Cancel this task?',
      message:
        'The task finishes its current batch before stopping. Anything already processed will not be rolled back.',
      confirmLabel: 'Cancel task',
    },
    docsUrl: `${DOCS}/cancel-an-api-task.html`,
    tags: ['tasks'],
  },
];

// ---------- Task monitoring ----------

const STATUS: Record<number, { state: TaskState; label: string }> = {
  0: { state: 'pending', label: 'Pending' },
  1: { state: 'running', label: 'Processing' },
  2: { state: 'completed', label: 'Completed' },
  3: { state: 'failed', label: 'Failed' },
  4: { state: 'expired', label: 'Expired' },
  5: { state: 'canceled', label: 'Canceled' },
};

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseProgress(body: unknown): TaskProgress {
  const data = (body ?? {}) as Record<string, unknown>;
  const status = STATUS[data.Status as number] ?? { state: 'unknown' as const, label: `Unknown (${String(data.Status)})` };
  return {
    state: status.state,
    statusLabel: status.label,
    processed: toNumber(data.Progress),
    total: toNumber(data.Total),
    created: typeof data.Created === 'string' ? data.Created : undefined,
    updated: typeof data.Updated === 'string' ? data.Updated : undefined,
    description: typeof data.Description === 'string' && data.Description ? data.Description : undefined,
  };
}

export const xconnectDataTools: ApiCategory = {
  id: 'xconnect-data-tools',
  name: 'xConnect Data Tools',
  shortName: 'xConnect',
  description:
    'Estimate, purge and export contacts and interactions in the xDB collection database, and monitor or cancel the resulting tasks.',
  icon: 'database',
  docsUrl: `${DOCS}/web-api-for-xconnect-data-tools.html`,
  requirements: [
    'The authenticating user must be an administrator or a member of sitecore\\Sitecore XConnect Data Admin.',
    'Requests are sent to the Content Management (CM) instance.',
  ],
  sections: [
    { id: 'estimate', name: 'Estimate', description: 'Preview how much data a filter matches.', operationIds: ['estimate-contacts', 'estimate-interactions'] },
    { id: 'purge', name: 'Purge', description: 'Permanently remove unwanted data.', operationIds: ['purge-contacts', 'purge-interactions'] },
    { id: 'export', name: 'Export', description: 'Back up or extract data to storage.', operationIds: ['export-contacts', 'export-interactions'] },
    { id: 'tasks', name: 'Tasks', description: 'Monitor and cancel registered tasks.', operationIds: ['task-progress', 'task-cancel'] },
  ],
  operations,
  taskMonitor: {
    progressOperationId: 'task-progress',
    cancelOperationId: 'task-cancel',
    taskIdField: 'taskId',
    pollIntervalMs: 3000,
    parseProgress,
  },
};
