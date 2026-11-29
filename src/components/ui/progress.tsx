import { cn } from '@/lib/utils';

type Tone = 'default' | 'success' | 'danger' | 'warning' | 'muted';

const tones: Record<Tone, string> = {
  default: 'bg-sky-500',
  success: 'bg-emerald-500',
  danger: 'bg-brand-500',
  warning: 'bg-amber-500',
  muted: 'bg-slate-400',
};

export interface ProgressBarProps {
  /** 0–100. Omit or pass null for an indeterminate bar. */
  value?: number | null;
  tone?: Tone;
  size?: 'sm' | 'md';
  animated?: boolean;
  label?: string;
  className?: string;
}

export function ProgressBar({ value, tone = 'default', size = 'md', animated = true, label, className }: ProgressBarProps) {
  const indeterminate = value === null || value === undefined;
  const clamped = indeterminate ? 0 : Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(clamped)}
      className={cn('relative w-full overflow-hidden rounded-full bg-slate-200', size === 'sm' ? 'h-1.5' : 'h-2.5', className)}
    >
      {indeterminate ? (
        <div className={cn('absolute inset-y-0 w-2/5 rounded-full', tones[tone], animated && 'animate-indeterminate')} />
      ) : (
        <div
          className={cn('h-full rounded-full transition-[width] duration-500 ease-out', tones[tone], animated && clamped < 100 && 'stripes')}
          style={{ width: `${clamped}%` }}
        />
      )}
    </div>
  );
}
