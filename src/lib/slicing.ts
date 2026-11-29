import type { SliceRunSettings } from './types';

export const DEFAULT_SLICE_SETTINGS: SliceRunSettings = {
  slices: 20,
  rangeStart: 0,
  rangeEnd: 1,
  pauseSeconds: 60,
  retries: 2,
  reduceBatchOnRetry: true,
  onFailure: 'stop',
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export function validateSliceSettings(s: SliceRunSettings): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!Number.isInteger(s.slices) || s.slices < 1 || s.slices > 1000) errors.slices = 'Enter a whole number from 1 to 1000.';
  if (!(s.rangeStart >= 0 && s.rangeStart < 1)) errors.rangeStart = 'Must be at least 0 and less than 1.';
  if (!(s.rangeEnd > 0 && s.rangeEnd <= 1)) errors.rangeEnd = 'Must be greater than 0 and at most 1.';
  else if (!(s.rangeEnd > s.rangeStart)) errors.rangeEnd = 'Must be greater than the range start.';
  if (!Number.isInteger(s.pauseSeconds) || s.pauseSeconds < 0 || s.pauseSeconds > 3600) errors.pauseSeconds = 'Enter 0 to 3600 seconds.';
  if (!Number.isInteger(s.retries) || s.retries < 0 || s.retries > 10) errors.retries = 'Enter 0 to 10.';
  if (s.onFailure !== 'stop' && s.onFailure !== 'skip') errors.onFailure = 'Invalid option.';
  return errors;
}

/** Splits the range into contiguous, equal-width percentile ranges. */
export function sliceRanges(s: SliceRunSettings): Array<{ start: number; end: number }> {
  const width = (s.rangeEnd - s.rangeStart) / s.slices;
  return Array.from({ length: s.slices }, (_, i) => ({
    start: round(s.rangeStart + width * i),
    end: i === s.slices - 1 ? s.rangeEnd : round(s.rangeStart + width * (i + 1)),
  }));
}

/** Overall completion in percent: finished slices plus the fraction of the current one. */
export function sliceRunPercent(run: { slices: Array<{ status: string; progress?: { processed: number | null; total: number | null } }> }): number {
  if (run.slices.length === 0) return 0;
  let done = 0;
  for (const slice of run.slices) {
    if (slice.status === 'completed' || slice.status === 'failed' || slice.status === 'canceled') done += 1;
    else if (slice.status === 'running' && slice.progress?.total && slice.progress.processed !== null) {
      done += Math.min(1, slice.progress.processed / slice.progress.total);
    }
  }
  return (done / run.slices.length) * 100;
}
