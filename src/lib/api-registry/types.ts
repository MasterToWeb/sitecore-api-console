export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';

export type FieldType =
  | 'integer'
  | 'number'
  | 'text'
  | 'textarea'
  | 'string-list'
  | 'boolean'
  | 'select'
  | 'multi-select'
  | 'guid';

/** What to send when the user leaves a field empty. */
export type EmptyBehavior = 'omit' | 'null' | 'empty-string' | 'empty-array';

export interface FieldOption {
  label: string;
  value: string;
  description?: string;
}

export interface FieldDef {
  /** Property / parameter name sent to the API. */
  name: string;
  label: string;
  type: FieldType;
  location?: 'body' | 'path' | 'query';
  required?: boolean;
  emptyBehavior?: EmptyBehavior;
  /** Initial value shown in the form (as typed by a user). */
  defaultValue?: string | boolean;
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  maxItems?: number;
  maxItemLength?: number;
  placeholder?: string;
  help?: string;
  options?: FieldOption[];
  /** multi-select: allow values that are not in `options`. */
  allowCustom?: boolean;
  /** multi-select: send a comma-separated string ('csv') or an array (default). */
  serialize?: 'csv' | 'array';
  /** Visual grouping in the form, e.g. "Filters" or "Processing". */
  group?: string;
  /** Remember the last submitted value in this browser. */
  remember?: boolean;
}

export type OperationResult =
  | { kind: 'task'; taskIdProperty: string }
  | { kind: 'count'; countProperty: string; label: string }
  | { kind: 'task-progress' }
  | { kind: 'contact' }
  | { kind: 'json' };

export interface ConfirmationSpec {
  title: string;
  message: string;
  confirmLabel?: string;
  /** Require the user to type the environment name to proceed. */
  requireEnvironmentName?: boolean;
}

export interface ApiOperation {
  id: string;
  name: string;
  summary: string;
  description?: string;
  method: HttpMethod;
  /** Relative to the environment's base URL. Use {name} for path fields. */
  path: string;
  /** Which environment URL the path is relative to. */
  target: 'cm';
  fields: FieldDef[];
  result: OperationResult;
  destructive?: boolean;
  confirmation?: ConfirmationSpec;
  /** Long-running request: shows an indeterminate progress bar while waiting. */
  longRunning?: boolean;
  timeoutMs?: number;
  /** Responses longer than this are truncated (default 2,000,000 characters). */
  maxResponseChars?: number;
  /** Allow editing the raw JSON body before sending. */
  allowRawBody?: boolean;
  /** Enables "Run in slices": the operation is registered repeatedly over sub-ranges of these fields. */
  slicing?: SlicingSpec;
  /** Cross-field validation; returns field name -> error message. */
  validate?: (request: BuiltRequest) => Record<string, string>;
  docsUrl?: string;
  tags?: string[];
}

export interface SlicingSpec {
  startField: string;
  endField: string;
  /** Field halved on retry when "reduce batch size on retry" is enabled. */
  batchSizeField?: string;
}

export type TaskState = 'pending' | 'running' | 'completed' | 'failed' | 'expired' | 'canceled' | 'unknown';

export interface TaskProgress {
  state: TaskState;
  statusLabel: string;
  processed: number | null;
  total: number | null;
  created?: string;
  updated?: string;
  description?: string;
}

export interface TaskMonitorSpec {
  progressOperationId: string;
  cancelOperationId?: string;
  taskIdField: string;
  pollIntervalMs: number;
  parseProgress: (body: unknown) => TaskProgress;
}

export interface ApiSection {
  id: string;
  name: string;
  description?: string;
  operationIds: string[];
}

export interface ApiCategory {
  id: string;
  name: string;
  shortName?: string;
  description: string;
  /** Key from the icon map in components/icon.tsx */
  icon: string;
  docsUrl?: string;
  requirements?: string[];
  sections: ApiSection[];
  operations: ApiOperation[];
  taskMonitor?: TaskMonitorSpec;
}

export type FormValues = Record<string, string | boolean>;

export interface BuiltRequest {
  method: HttpMethod;
  path: string;
  query: Record<string, string>;
  body?: Record<string, unknown>;
}
