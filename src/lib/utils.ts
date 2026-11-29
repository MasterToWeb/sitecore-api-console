export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : new Intl.NumberFormat().format(value);
}

export function formatDateTime(value: string | number | undefined): string {
  if (value === undefined) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export function formatRelative(value: string | number | undefined): string {
  if (value === undefined) return '—';
  const diff = new Date(value).getTime() - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), 'second');
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour');
  return rtf.format(Math.round(diff / 86_400_000), 'day');
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

export const envColorClasses: Record<string, { dot: string; badge: string; ring: string }> = {
  slate: { dot: 'bg-slate-400', badge: 'bg-slate-100 text-slate-700', ring: 'ring-slate-300' },
  red: { dot: 'bg-red-500', badge: 'bg-red-100 text-red-700', ring: 'ring-red-300' },
  amber: { dot: 'bg-amber-500', badge: 'bg-amber-100 text-amber-800', ring: 'ring-amber-300' },
  emerald: { dot: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700', ring: 'ring-emerald-300' },
  sky: { dot: 'bg-sky-500', badge: 'bg-sky-100 text-sky-700', ring: 'ring-sky-300' },
  violet: { dot: 'bg-violet-500', badge: 'bg-violet-100 text-violet-700', ring: 'ring-violet-300' },
  pink: { dot: 'bg-pink-500', badge: 'bg-pink-100 text-pink-700', ring: 'ring-pink-300' },
};
