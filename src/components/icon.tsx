import { Activity, Boxes, Database, FileDown, Gauge, ListChecks, Trash2, UserRound, type LucideIcon, type LucideProps } from 'lucide-react';

/** Icons referenced by name from the API registry. Add entries when registering new categories. */
const icons: Record<string, LucideIcon> = {
  database: Database,
  boxes: Boxes,
  activity: Activity,
  estimate: Gauge,
  purge: Trash2,
  export: FileDown,
  tasks: ListChecks,
  user: UserRound,
};

export function Icon({ name, ...props }: { name: string } & LucideProps) {
  const Component = icons[name] ?? Boxes;
  return <Component {...props} />;
}
