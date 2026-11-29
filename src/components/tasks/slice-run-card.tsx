'use client';

import { CircleCheck, CircleX, Clock, Loader2, Pause, Play, SkipForward, Trash2, XOctagon } from 'lucide-react';
import { isRunActive, useSliceRuns } from '@/components/providers/slice-run-provider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { ProgressBar } from '@/components/ui/progress';
import { sliceRunPercent } from '@/lib/slicing';
import type { SliceRun, SliceState } from '@/lib/types';
import { cn, formatDateTime, formatDuration, formatNumber } from '@/lib/utils';

const runTone = { running: 'blue', paused: 'amber', completed: 'green', failed: 'red', canceled: 'slate' } as const;

function SliceStatusIcon({ slice }: { slice: SliceState }) {
  switch (slice.status) {
    case 'running':
      return <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />;
    case 'completed':
      return <CircleCheck className="h-3.5 w-3.5 text-emerald-500" />;
    case 'failed':
      return <CircleX className="h-3.5 w-3.5 text-brand-500" />;
    case 'canceled':
      return <XOctagon className="h-3.5 w-3.5 text-amber-500" />;
    default:
      return <Clock className="h-3.5 w-3.5 text-slate-400" />;
  }
}

function sliceDuration(slice: SliceState): string {
  if (!slice.startedAt) return '—';
  const end = slice.finishedAt ? new Date(slice.finishedAt).getTime() : Date.now();
  return formatDuration(end - new Date(slice.startedAt).getTime());
}

export function SliceRunCard({ run, compact }: { run: SliceRun; compact?: boolean }) {
  const { runAction, removeRun } = useSliceRuns();
  const active = isRunActive(run);
  const percent = sliceRunPercent(run);
  const current = run.slices[run.currentIndex];
  const done = run.slices.filter((s) => s.status === 'completed').length;
  const failed = run.slices.filter((s) => s.status === 'failed').length;
  const processed = run.slices.reduce((sum, s) => sum + (s.progress?.processed ?? 0), 0);
  const waitingSeconds = run.status === 'running' && current?.status === 'waiting' && run.nextActionAt ? Math.max(0, Math.ceil((run.nextActionAt - Date.now()) / 1000)) : 0;

  return (
    <div className={cn('rounded-xl border bg-white p-4 shadow-sm', run.status === 'paused' ? 'border-amber-200' : 'border-slate-200')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium text-slate-900">
            <SkipForward className="h-4 w-4 text-slate-400" />
            {run.label} <span className="font-normal text-slate-500">· {run.envName}</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {run.settings.slices} slices over {run.settings.rangeStart}–{run.settings.rangeEnd} · started {formatDateTime(run.createdAt)}
          </p>
        </div>
        <Badge tone={runTone[run.status]}>{run.status === 'running' ? `Slice ${Math.min(run.currentIndex + 1, run.slices.length)} of ${run.slices.length}` : run.status}</Badge>
      </div>

      <div className="mt-4 space-y-1.5">
        <ProgressBar
          value={percent}
          tone={run.status === 'failed' ? 'danger' : run.status === 'completed' ? (failed ? 'warning' : 'success') : run.status === 'paused' ? 'warning' : 'default'}
          animated={run.status === 'running'}
          label="Overall progress"
        />
        <div className="flex justify-between text-xs text-slate-500">
          <span>
            {done} of {run.slices.length} slices done{failed ? ` · ${failed} failed` : ''} · {formatNumber(processed)} items processed
          </span>
          <span>{percent.toFixed(1)}%</span>
        </div>
      </div>

      {current && current.status === 'running' && (
        <div className="mt-3 space-y-1 rounded-lg bg-slate-50 p-2.5">
          <div className="flex justify-between text-xs text-slate-600">
            <span>
              Current slice {current.start}–{current.end} · {current.progress?.statusLabel ?? 'Registered'}
              {current.attempts > 1 ? ` · attempt ${current.attempts}` : ''}
            </span>
            <span>
              {formatNumber(current.progress?.processed)} / {current.progress?.total ? formatNumber(current.progress.total) : '?'}
            </span>
          </div>
          <ProgressBar
            size="sm"
            value={current.progress?.total ? ((current.progress.processed ?? 0) / current.progress.total) * 100 : null}
            label="Current slice progress"
          />
        </div>
      )}
      {waitingSeconds > 0 && <p className="mt-3 text-xs text-slate-500">Next slice starts in {waitingSeconds}s…</p>}

      {run.message && (
        <p className={cn('mt-3 rounded-md px-2.5 py-1.5 text-xs', run.status === 'failed' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-800')}>{run.message}</p>
      )}

      {!compact && (
        <div className="mt-4 max-h-72 overflow-y-auto rounded-lg border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-2.5 py-1.5 font-medium">#</th>
                <th className="px-2.5 py-1.5 font-medium">Range</th>
                <th className="px-2.5 py-1.5 font-medium">Status</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Items</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Duration</th>
                <th className="px-2.5 py-1.5 text-right font-medium">Tries</th>
                <th className="px-2.5 py-1.5 font-medium">Task ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {run.slices.map((slice) => (
                <tr key={slice.index} className={cn(slice.index === run.currentIndex && active && 'bg-sky-50/50')}>
                  <td className="px-2.5 py-1.5 text-slate-500">{slice.index + 1}</td>
                  <td className="px-2.5 py-1.5 font-mono text-slate-700">
                    {slice.start}–{slice.end}
                  </td>
                  <td className="px-2.5 py-1.5">
                    <span className="inline-flex items-center gap-1.5 capitalize text-slate-700" title={slice.error}>
                      <SliceStatusIcon slice={slice} />
                      {slice.status}
                      {slice.batchSize ? <span className="text-slate-400 normal-case">(batch {slice.batchSize})</span> : null}
                    </span>
                  </td>
                  <td className="px-2.5 py-1.5 text-right text-slate-700">{formatNumber(slice.progress?.processed)}</td>
                  <td className="px-2.5 py-1.5 text-right text-slate-500">{sliceDuration(slice)}</td>
                  <td className="px-2.5 py-1.5 text-right text-slate-500">{slice.attempts || '—'}</td>
                  <td className="max-w-[8rem] truncate px-2.5 py-1.5 font-mono text-slate-400" title={slice.taskId}>
                    {slice.taskId ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        {run.status === 'running' && (
          <Button size="sm" variant="outline" onClick={() => runAction(run, 'pause')}>
            <Pause className="h-3.5 w-3.5" /> Pause
          </Button>
        )}
        {(run.status === 'paused' || run.status === 'failed') && (
          <Button size="sm" onClick={() => runAction(run, 'resume')}>
            <Play className="h-3.5 w-3.5" /> {run.status === 'failed' ? 'Retry failed slice' : 'Resume'}
          </Button>
        )}
        {active && (
          <Button size="sm" variant="outline" className="text-brand-700" onClick={() => runAction(run, 'cancel')}>
            <XOctagon className="h-3.5 w-3.5" /> Cancel
          </Button>
        )}
        {!active && (
          <Button size="sm" variant="ghost" onClick={() => removeRun(run)}>
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </Button>
        )}
      </div>
    </div>
  );
}
