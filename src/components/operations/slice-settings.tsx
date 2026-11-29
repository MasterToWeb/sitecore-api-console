'use client';

import { SkipForward } from 'lucide-react';
import { Checkbox, Field, Input, Select } from '@/components/ui/form';
import { sliceRanges } from '@/lib/slicing';
import type { SliceRunSettings } from '@/lib/types';

/** Form state keeps raw strings so users can type freely; parsed on submit. */
export interface SliceFormState {
  enabled: boolean;
  slices: string;
  rangeStart: string;
  rangeEnd: string;
  pauseSeconds: string;
  retries: string;
  reduceBatchOnRetry: boolean;
  onFailure: 'stop' | 'skip';
}

export function toSliceSettings(form: SliceFormState): SliceRunSettings {
  return {
    slices: Number(form.slices),
    rangeStart: Number(form.rangeStart),
    rangeEnd: Number(form.rangeEnd),
    pauseSeconds: Number(form.pauseSeconds),
    retries: Number(form.retries),
    reduceBatchOnRetry: form.reduceBatchOnRetry,
    onFailure: form.onFailure,
  };
}

export function SliceSettingsPanel({
  form,
  onChange,
  errors,
  disabled,
}: {
  form: SliceFormState;
  onChange: (form: SliceFormState) => void;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  const set = <K extends keyof SliceFormState>(key: K, value: SliceFormState[K]) => onChange({ ...form, [key]: value });
  const settings = toSliceSettings(form);
  const preview = Object.keys(errors).length === 0 && settings.slices > 0 && settings.slices <= 1000 && settings.rangeEnd > settings.rangeStart ? sliceRanges(settings) : [];

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start gap-3 px-5 py-4">
        <SkipForward className="mt-0.5 h-5 w-5 text-slate-400" />
        <Checkbox
          label="Run in slices"
          description="Register the task repeatedly over small percentile ranges, one after another, with retries. Keeps tasks short to avoid cursor expiry and SQL timeouts. Runs on the app server, so you can close the browser."
          checked={form.enabled}
          onChange={(e) => set('enabled', e.target.checked)}
          disabled={disabled}
        />
      </div>
      {form.enabled && (
        <div className="space-y-4 border-t border-slate-100 px-5 py-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Number of slices" htmlFor="slice-count" error={errors.slices}>
              <Input id="slice-count" type="number" min={1} max={1000} value={form.slices} onChange={(e) => set('slices', e.target.value)} invalid={!!errors.slices} disabled={disabled} />
            </Field>
            <Field label="Range start" htmlFor="slice-start" error={errors.rangeStart}>
              <Input id="slice-start" type="number" min={0} max={1} step={0.01} value={form.rangeStart} onChange={(e) => set('rangeStart', e.target.value)} invalid={!!errors.rangeStart} disabled={disabled} />
            </Field>
            <Field label="Range end" htmlFor="slice-end" error={errors.rangeEnd}>
              <Input id="slice-end" type="number" min={0} max={1} step={0.01} value={form.rangeEnd} onChange={(e) => set('rangeEnd', e.target.value)} invalid={!!errors.rangeEnd} disabled={disabled} />
            </Field>
            <Field label="Pause between slices (s)" htmlFor="slice-pause" error={errors.pauseSeconds}>
              <Input id="slice-pause" type="number" min={0} max={3600} value={form.pauseSeconds} onChange={(e) => set('pauseSeconds', e.target.value)} invalid={!!errors.pauseSeconds} disabled={disabled} />
            </Field>
            <Field label="Retries per slice" htmlFor="slice-retries" error={errors.retries}>
              <Input id="slice-retries" type="number" min={0} max={10} value={form.retries} onChange={(e) => set('retries', e.target.value)} invalid={!!errors.retries} disabled={disabled} />
            </Field>
            <Field label="On repeated failure" htmlFor="slice-failure">
              <Select id="slice-failure" value={form.onFailure} onChange={(e) => set('onFailure', e.target.value as SliceFormState['onFailure'])} disabled={disabled}>
                <option value="stop">Stop the run</option>
                <option value="skip">Skip the slice and continue</option>
              </Select>
            </Field>
          </div>
          <Checkbox
            label="Halve batch size on each retry"
            description="e.g. 50 → 25 → 12, so retries put less load on SQL."
            checked={form.reduceBatchOnRetry}
            onChange={(e) => set('reduceBatchOnRetry', e.target.checked)}
            disabled={disabled}
          />
          {preview.length > 0 && (
            <p className="text-xs text-slate-500">
              Slices: <span className="font-mono">{preview.slice(0, 3).map((r) => `${r.start}–${r.end}`).join(', ')}</span>
              {preview.length > 3 && <> … <span className="font-mono">{`${preview[preview.length - 1].start}–${preview[preview.length - 1].end}`}</span></>}
              {' '}(≈{((settings.rangeEnd - settings.rangeStart) / settings.slices * 100).toFixed(1)}% of matching data each)
            </p>
          )}
        </div>
      )}
    </div>
  );
}
