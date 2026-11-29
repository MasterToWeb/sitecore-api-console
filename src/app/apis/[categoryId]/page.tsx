import { BookOpen, ChevronRight, Info, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/icon';
import { Badge, Card, MethodBadge } from '@/components/ui/misc';
import { getCategory } from '@/lib/api-registry';

export default async function CategoryPage({ params }: { params: Promise<{ categoryId: string }> }) {
  const category = getCategory((await params).categoryId);
  if (!category) notFound();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-slate-900 p-3 text-white">
            <Icon name={category.icon} className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">{category.name}</h1>
            <p className="mt-1 max-w-2xl text-slate-600">{category.description}</p>
          </div>
        </div>
        {category.docsUrl && (
          <a href={category.docsUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 text-sm text-sky-700 hover:underline">
            <BookOpen className="h-4 w-4" /> Documentation
          </a>
        )}
      </div>

      {category.requirements && (
        <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50 px-5 py-4 text-sm text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <ul className="space-y-1">
            {category.requirements.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {category.sections.map((section) => (
        <section key={section.id}>
          <div className="mb-3">
            <h2 className="text-lg font-semibold text-slate-900">{section.name}</h2>
            {section.description && <p className="text-sm text-slate-500">{section.description}</p>}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {section.operationIds.map((id) => {
              const op = category.operations.find((o) => o.id === id);
              if (!op) return null;
              return (
                <Link key={op.id} href={`/apis/${category.id}/${op.id}`} className="group">
                  <Card className="h-full px-5 py-4 transition-shadow group-hover:shadow-md group-hover:ring-1 group-hover:ring-slate-300">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-semibold text-slate-900">{op.name}</h3>
                      <ChevronRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{op.summary}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <MethodBadge method={op.method} />
                      <code className="truncate text-xs text-slate-500">{op.path}</code>
                      {op.destructive && (
                        <Badge tone="red">
                          <ShieldAlert className="h-3 w-3" /> Destructive
                        </Badge>
                      )}
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
