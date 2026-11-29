'use client';

import { LayoutDashboard, ListChecks, Server } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { EnvironmentSwitcher } from '@/components/environments/environment-switcher';
import { Icon } from '@/components/icon';
import { isRunActive, useSliceRuns } from '@/components/providers/slice-run-provider';
import { isTaskActive, useTasks } from '@/components/providers/task-provider';
import { categories } from '@/lib/api-registry';
import { cn } from '@/lib/utils';

function NavLink({ href, active, children, badge }: { href: string; active: boolean; children: React.ReactNode; badge?: number }) {
  return (
    <Link
      href={href}
      className={cn(
        'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
        active ? 'bg-slate-800 font-medium text-white' : 'text-slate-300 hover:bg-slate-800/60 hover:text-white',
      )}
    >
      {children}
      {!!badge && <span className="ml-auto rounded-full bg-sky-500 px-1.5 text-xs font-semibold text-white">{badge}</span>}
    </Link>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const { tasks } = useTasks();
  const { runs } = useSliceRuns();
  const activeTasks = tasks.filter(isTaskActive).length + runs.filter(isRunActive).length;

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col bg-slate-900 text-slate-200">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">S</div>
        <div>
          <p className="text-sm font-semibold text-white">Sitecore API Console</p>
          <p className="text-xs text-slate-400">Environment toolkit</p>
        </div>
      </div>

      <div className="px-4">
        <EnvironmentSwitcher />
      </div>

      <nav className="mt-6 flex-1 space-y-6 overflow-y-auto px-3 pb-6">
        <div className="space-y-0.5">
          <NavLink href="/" active={pathname === '/'}>
            <LayoutDashboard className="h-4 w-4" /> Dashboard
          </NavLink>
          <NavLink href="/tasks" active={pathname === '/tasks'} badge={activeTasks}>
            <ListChecks className="h-4 w-4" /> Tasks
          </NavLink>
          <NavLink href="/environments" active={pathname === '/environments'}>
            <Server className="h-4 w-4" /> Environments
          </NavLink>
        </div>

        {categories.map((category) => {
          const base = `/apis/${category.id}`;
          return (
            <div key={category.id}>
              <Link
                href={base}
                className={cn(
                  'mb-1 flex items-center gap-2 px-3 text-xs font-semibold uppercase tracking-wide',
                  pathname === base ? 'text-white' : 'text-slate-400 hover:text-slate-200',
                )}
              >
                <Icon name={category.icon} className="h-3.5 w-3.5" />
                {category.name}
              </Link>
              {category.sections.map((section) => (
                <div key={section.id} className="mt-2">
                  <p className="px-3 pb-0.5 text-[11px] font-medium text-slate-500">{section.name}</p>
                  {section.operationIds.map((opId) => {
                    const op = category.operations.find((o) => o.id === opId);
                    if (!op) return null;
                    const href = `${base}/${op.id}`;
                    return (
                      <NavLink key={op.id} href={href} active={pathname === href}>
                        <span className={cn('h-1.5 w-1.5 rounded-full', op.destructive ? 'bg-brand-500' : 'bg-slate-500')} />
                        {op.name}
                      </NavLink>
                    );
                  })}
                </div>
              ))}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
