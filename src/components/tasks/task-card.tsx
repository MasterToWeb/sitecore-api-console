'use client';

import { CircleCheck, CircleSlash, CircleX, Clock, Loader2, PauseCircle, RefreshCw, Trash2, XOctagon } from 'lucide-react';
import { useState } from 'react';
import { isTaskActive, useTasks, type TrackedTask } from '@/components/providers/task-provider';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/misc';
import { ProgressBar } from '@/components/ui/progress';
import { getCategory, type TaskState } from '@/lib/api-registry';
import { cn, formatDateTime, formatNumber, formatRelative } from '@/lib/utils';

const stateStyle: Record<TaskState, { tone: 'slate' | 'green' | 'red' | 'amber' | 'blue'; bar: 'default' | 'success' | 'danger' | 'warning' | 'muted'; icon: React.ReactNode }> = {
  pending: { tone: 'slate', bar: 'muted', icon: <Clock className="h-4 w-4 text-slate-500" /> },
  running: { tone: 'blue', bar: 'default', icon: <Loader2 className="h-4 w-4 animate-spin text-sky-500" /> },
  completed: { tone: 'green', bar: 'success', icon: <CircleCheck className="h-4 w-4 text-emerald-500" /> },
  failed: { tone: 'red', bar: 'danger', icon: <CircleX className="h-4 w-4 text-brand-500" /> },
  expired: { tone: 'amber', bar: 'warning', icon: <CircleSlash className="h-4 w-4 text-amber-500" /> },
  canceled: { tone: 'amber', bar: 'warning', icon: <XOctagon className="h-4 w-4 text-amber-500" /> },
  unknown: { tone: 'slate', bar: 'muted', icon: <Clock className="h-4 w-4 text-slate-400" /> },
};

export function TaskCard({ task, compact }: { task: TrackedTask; compact?: boolean }) {
  const { refreshTask, cancelTask, removeTask } = useTasks();
  const [refreshing, setRefreshing] = useState(false);
  const progress = task.progress;
  const state = progress?.state ?? 'pending';
  const style = stateStyle[state];
  const active = isTaskActive(task);
  const canCancel = active && !!getCategory(task.categoryId)?.taskMonitor?.cancelOperationId;

  const percent =
    state === 'completed'
      ? 100
      : progress?.total && progress.total > 0 && progress.processed !== null
        ? (progress.processed / progress.total) * 100
        : active
          ? null
          : 0;

  const refresh = async () => {
    setRefreshing(true);
    await refreshTask(task.taskId);
    setRefreshing(false);
  };

  return (
    <div className={cn('rounded-xl border bg-white p-4 shadow-sm', task.paused ? 'border-amber-200' : 'border-slate-200')}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="mt-0.5">{task.paused ? <PauseCircle className="h-4 w-4 text-amber-500" /> : style.icon}</div>
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900">{task.label}</p>
            <p className="truncate font-mono text-xs text-slate-500" title={task.taskId}>
              {task.taskId}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Badge tone={style.tone}>{progress?.statusLabel ?? 'Waiting…'}</Badge>
          {task.cancelRequested && active && <Badge tone="amber">Cancel requested</Badge>}
        </div>
      </div>

      <div className="mt-4 space-y-1.5">
        <ProgressBar value={percent} tone={style.bar} animated={active && !task.paused} label={`${task.label} progress`} />
        <div className="flex justify-between text-xs text-slate-500">
          <span>
            {formatNumber(progress?.processed)} / {progress?.total ? formatNumber(progress.total) : '?'} items
            {percent !== null && progress?.total ? ` · ${percent.toFixed(1)}%` : ''}
          </span>
          <span title={formatDateTime(task.lastCheckedAt)}>{task.lastCheckedAt ? `Checked ${formatRelative(task.lastCheckedAt)}` : 'Not checked yet'}</span>
        </div>
      </div>

      {task.error && <p className="mt-3 rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">{task.error}</p>}
      {progress?.description && <p className="mt-3 text-sm text-slate-600">{progress.description}</p>}

      {!compact && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Environment</dt>
            <dd className="truncate text-slate-800">{task.envName}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Created</dt>
            <dd className="text-slate-800">{formatDateTime(progress?.created ?? task.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Last update</dt>
            <dd className="text-slate-800">{formatDateTime(progress?.updated)}</dd>
          </div>
        </dl>
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={refresh} loading={refreshing}>
          {!refreshing && <RefreshCw className="h-3.5 w-3.5" />} Refresh
        </Button>
        {canCancel && (
          <Button size="sm" variant="outline" onClick={() => cancelTask(task.taskId)} className="text-brand-700">
            <XOctagon className="h-3.5 w-3.5" /> Cancel task
          </Button>
        )}
        {!active && (
          <Button size="sm" variant="ghost" onClick={() => removeTask(task.taskId)} aria-label="Remove from list">
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </Button>
        )}
      </div>
    </div>
  );
}
