import { appConfig } from '@/lib/config';
import { xconnectDataTools } from './categories/xconnect-data-tools';
import { xdbContactTools } from './categories/xdb-contact-tools';
import type { ApiCategory, ApiOperation, BuiltRequest, FieldDef, FormValues } from './types';

export * from './types';

/** Register new API categories here. Feature-flagged categories are omitted entirely (UI and server). */
export const categories: ApiCategory[] = [xconnectDataTools, ...(appConfig.features.xdbContacts ? [xdbContactTools] : [])];

export function getCategory(categoryId: string): ApiCategory | undefined {
  return categories.find((c) => c.id === categoryId);
}

export function getOperation(categoryId: string, operationId: string): ApiOperation | undefined {
  return getCategory(categoryId)?.operations.find((o) => o.id === operationId);
}

export function defaultValues(operation: ApiOperation): FormValues {
  const values: FormValues = {};
  for (const field of operation.fields) {
    values[field.name] = field.defaultValue ?? (field.type === 'boolean' ? false : '');
  }
  return values;
}

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function emptyValue(field: FieldDef): { send: boolean; value?: unknown } {
  switch (field.emptyBehavior ?? 'omit') {
    case 'null':
      return { send: true, value: null };
    case 'empty-string':
      return { send: true, value: '' };
    case 'empty-array':
      return { send: true, value: [] };
    default:
      return { send: false };
  }
}

function convertField(field: FieldDef, raw: string | boolean | undefined): { value?: unknown; send: boolean; error?: string } {
  if (field.type === 'boolean') {
    return { send: true, value: raw === true || raw === 'true' };
  }

  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    if (field.required && (field.emptyBehavior ?? 'omit') === 'omit') {
      return { send: false, error: `${field.label} is required.` };
    }
    return emptyValue(field);
  }

  switch (field.type) {
    case 'integer':
    case 'number': {
      const num = Number(text);
      if (!Number.isFinite(num)) return { send: false, error: `${field.label} must be a number.` };
      if (field.type === 'integer' && !Number.isInteger(num)) return { send: false, error: `${field.label} must be a whole number.` };
      if (field.min !== undefined && num < field.min) return { send: false, error: `${field.label} must be at least ${field.min}.` };
      if (field.max !== undefined && num > field.max) return { send: false, error: `${field.label} must be at most ${field.max}.` };
      return { send: true, value: num };
    }
    case 'guid':
      if (!GUID_RE.test(text)) return { send: false, error: `${field.label} must be a GUID.` };
      return { send: true, value: text };
    case 'string-list': {
      const items = text.split(/[\s,]+/).filter(Boolean);
      if (field.maxItems !== undefined && items.length > field.maxItems) {
        return { send: false, error: `${field.label} accepts at most ${field.maxItems} items.` };
      }
      if (field.maxItemLength !== undefined && items.some((i) => i.length > field.maxItemLength!)) {
        return { send: false, error: `Each ${field.label.toLowerCase()} item must be at most ${field.maxItemLength} characters.` };
      }
      return { send: true, value: items };
    }
    case 'select':
      if (field.options && !field.options.some((o) => o.value === text)) {
        return { send: false, error: `${field.label} has an invalid value.` };
      }
      return { send: true, value: text };
    case 'multi-select': {
      const items = [...new Set(text.split(',').map((i) => i.trim()).filter(Boolean))];
      if (!field.allowCustom && field.options) {
        const unknown = items.find((i) => !field.options!.some((o) => o.value === i));
        if (unknown) return { send: false, error: `${field.label} has an invalid value: ${unknown}.` };
      }
      if (field.maxItems !== undefined && items.length > field.maxItems) {
        return { send: false, error: `${field.label} accepts at most ${field.maxItems} items.` };
      }
      if (field.serialize !== 'csv') return { send: true, value: items };
      const joined = items.join(',');
      if (field.maxLength !== undefined && joined.length > field.maxLength) {
        return { send: false, error: `${field.label} must be at most ${field.maxLength} characters.` };
      }
      return { send: true, value: joined };
    }
    default:
      if (field.maxLength !== undefined && text.length > field.maxLength) {
        return { send: false, error: `${field.label} must be at most ${field.maxLength} characters.` };
      }
      return { send: true, value: text };
  }
}

export interface BuildResult {
  request: BuiltRequest;
  errors: Record<string, string>;
}

/** Converts form values into an HTTP request description. Used for preview (client) and execution (server). */
export function buildRequest(operation: ApiOperation, values: FormValues): BuildResult {
  const errors: Record<string, string> = {};
  const query: Record<string, string> = {};
  const body: Record<string, unknown> = {};
  let path = operation.path;

  for (const field of operation.fields) {
    const result = convertField(field, values[field.name]);
    if (result.error) {
      errors[field.name] = result.error;
      continue;
    }
    if (!result.send) continue;

    const location = field.location ?? 'body';
    if (location === 'path') {
      path = path.replace(`{${field.name}}`, encodeURIComponent(String(result.value ?? '')));
    } else if (location === 'query') {
      if (result.value !== null && result.value !== undefined) query[field.name] = String(result.value);
    } else {
      body[field.name] = result.value;
    }
  }

  const hasBody = operation.method !== 'GET' && operation.fields.some((f) => (f.location ?? 'body') === 'body');
  const request: BuiltRequest = { method: operation.method, path, query, body: hasBody ? body : undefined };

  if (Object.keys(errors).length === 0 && operation.validate) {
    Object.assign(errors, operation.validate(request));
  }
  return { request, errors };
}

export function buildUrl(baseUrl: string, request: BuiltRequest): string {
  const url = new URL(baseUrl.replace(/\/+$/, '') + request.path);
  for (const [key, value] of Object.entries(request.query)) url.searchParams.set(key, value);
  return url.toString();
}
