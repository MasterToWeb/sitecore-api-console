'use client';

import { ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isRunActive, useSliceRuns } from '@/components/providers/slice-run-provider';
import { isTaskActive, useTasks } from '@/components/providers/task-provider';
import { SliceRunCard } from '@/components/tasks/slice-run-card';
import { TaskCard } from '@/components/tasks/task-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'active' | 'finished';

export default function TasksPage() {
  const { tasks, clearFinished } = useTasks();
  const { runs } = useSliceRuns();
  const [filter, setFilter] = useState<Filter>('all');

  const counts = useMemo(() => {
    const active = tasks.filter(isTaskActive).length;
    return { all: tasks.length, active, finished: tasks.length - active };
  }, [tasks]);

  const visible = tasks.filter((t) => (filter === 'all' ? true : filter === 'active' ? isTaskActive(t) : !isTaskActive(t)));
  const visibleRuns = runs.filter((r) => (filter === 'all' ? true : filter === 'active' ? isRunActive(r) : !isRunActive(r)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Tasks</h1>
          <p className="mt-1 text-slate-600">Registered tasks are monitored automatically while this app is open.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1">
            {(['all', 'active', 'finished'] as Filter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn('rounded-md px-3 py-1 text-sm capitalize', filter === f ? 'bg-white font-medium shadow-sm' : 'text-slate-600 hover:text-slate-900')}
              >
                {f} <span className="text-slate-400">{counts[f]}</span>
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" onClick={clearFinished} disabled={counts.finished === 0}>
            Clear finished
          </Button>
        </div>
      </div>

      {visibleRuns.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">Sliced runs</h2>
          {visibleRuns.map((run) => (
            <SliceRunCard key={run.id} run={run} />
          ))}
        </section>
      )}

      {visibleRuns.length > 0 && <h2 className="text-lg font-semibold text-slate-900">Individual tasks</h2>}
      {visible.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="h-8 w-8" />}
          title="No tasks here"
          description="Tasks appear when you register a purge or export, or choose to track a task from the Task progress page."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((task) => (
            <TaskCard key={task.taskId} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
