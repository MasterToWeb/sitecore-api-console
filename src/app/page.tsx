'use client';

import { ArrowRight, ListChecks, Server } from 'lucide-react';
import Link from 'next/link';
import { Icon } from '@/components/icon';
import { useEnvironments } from '@/components/providers/environment-provider';
import { isRunActive, useSliceRuns } from '@/components/providers/slice-run-provider';
import { isTaskActive, useTasks } from '@/components/providers/task-provider';
import { SliceRunCard } from '@/components/tasks/slice-run-card';
import { TaskCard } from '@/components/tasks/task-card';
import { Button } from '@/components/ui/button';
import { Card, EmptyState } from '@/components/ui/misc';
import { categories } from '@/lib/api-registry';
import { cn, envColorClasses } from '@/lib/utils';

export default function DashboardPage() {
  const { environments, activeEnvironment, isConnected, requestConnection, openEditor, loading } = useEnvironments();
  const { tasks } = useTasks();
  const activeTasks = tasks.filter(isTaskActive);
  const activeRuns = useSliceRuns().runs.filter(isRunActive);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Welcome</h1>
        <p className="mt-1 text-slate-600">Pick an environment, sign in, and run Sitecore API operations from a friendly interface.</p>
      </div>

      {!loading && environments.length === 0 ? (
        <EmptyState
          icon={<Server className="h-8 w-8" />}
          title="Add your first environment"
          description="Configure the CM and Identity Server URLs for a Sitecore instance. Credentials can be saved securely on this machine."
          action={<Button onClick={() => openEditor()}>Add environment</Button>}
        />
      ) : (
        activeEnvironment && (
          <Card className="flex flex-wrap items-center gap-4 px-5 py-4">
            <span className={cn('h-3 w-3 rounded-full', envColorClasses[activeEnvironment.color]?.dot)} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{activeEnvironment.name}</p>
              <p className="truncate font-mono text-xs text-slate-500">{activeEnvironment.cmUrl}</p>
            </div>
            {isConnected(activeEnvironment) ? (
              <span className="text-sm font-medium text-emerald-600">Connected</span>
            ) : (
              <Button onClick={() => requestConnection(activeEnvironment)}>Sign in</Button>
            )}
            <Link href="/environments" className="text-sm text-sky-700 hover:underline">
              Manage environments
            </Link>
          </Card>
        )
      )}

      <section>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">API categories</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {categories.map((category) => (
            <Link key={category.id} href={`/apis/${category.id}`} className="group">
              <Card className="h-full px-5 py-5 transition-shadow group-hover:shadow-md">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-slate-900 p-2 text-white">
                    <Icon name={category.icon} className="h-5 w-5" />
                  </div>
                  <h3 className="font-semibold text-slate-900">{category.name}</h3>
                </div>
                <p className="mt-3 text-sm text-slate-600">{category.description}</p>
                <p className="mt-4 flex items-center gap-1 text-sm font-medium text-sky-700">
                  {category.operations.length} operations <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </p>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Running tasks</h2>
          <Link href="/tasks" className="text-sm text-sky-700 hover:underline">
            View all
          </Link>
        </div>
        {activeTasks.length === 0 && activeRuns.length === 0 ? (
          <EmptyState icon={<ListChecks className="h-7 w-7" />} title="Nothing running" description="Registered purge and export tasks show live progress here." />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {activeRuns.map((run) => (
              <SliceRunCard key={run.id} run={run} compact />
            ))}
            {activeTasks.slice(0, 4).map((task) => (
              <TaskCard key={task.taskId} task={task} compact />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
