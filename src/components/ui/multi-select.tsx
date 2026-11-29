'use client';

import { Check, ChevronDown, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FieldOption } from '@/lib/api-registry';
import { cn } from '@/lib/utils';

export interface MultiSelectProps {
  id?: string;
  /** Comma-separated selected values. */
  value: string;
  onChange: (value: string) => void;
  options: FieldOption[];
  allowCustom?: boolean;
  /** Key used to remember custom values in this browser. */
  storageKey?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
}

const split = (value: string) => value.split(',').map((v) => v.trim()).filter(Boolean);

export function MultiSelect({ id, value, onChange, options, allowCustom, storageKey, placeholder, disabled, invalid }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const [saved, setSaved] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const selected = split(value);

  useEffect(() => {
    if (!storageKey) return;
    try {
      setSaved(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
    } catch {
      setSaved([]);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const allOptions = useMemo(() => {
    const known = new Set(options.map((o) => o.value));
    const extra = [...saved, ...selected].filter((v, i, arr) => !known.has(v) && arr.indexOf(v) === i);
    return [...options, ...extra.map((v) => ({ label: v, value: v, description: 'Custom condition' }))];
  }, [options, saved, selected]);

  const labelFor = (v: string) => options.find((o) => o.value === v)?.label ?? v;

  const toggle = (v: string) => onChange((selected.includes(v) ? selected.filter((s) => s !== v) : [...selected, v]).join(','));

  const addCustom = () => {
    const key = custom.trim();
    if (!key || key.includes(',')) return;
    if (!selected.includes(key)) onChange([...selected, key].join(','));
    if (storageKey && !saved.includes(key) && !options.some((o) => o.value === key)) {
      const next = [...saved, key];
      setSaved(next);
      localStorage.setItem(storageKey, JSON.stringify(next));
    }
    setCustom('');
  };

  return (
    <div ref={ref} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex min-h-9 w-full items-center gap-1.5 rounded-lg border bg-white px-2 py-1 text-left text-sm shadow-sm focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500',
          invalid ? 'border-brand-500 focus:ring-brand-200' : 'border-slate-300 focus:border-slate-400 focus:ring-slate-200',
        )}
      >
        <span className="flex flex-1 flex-wrap gap-1">
          {selected.length === 0 && <span className="px-1 text-slate-400">None (no extra conditions)</span>}
          {selected.map((v) => (
            <span key={v} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              {labelFor(v)}
              {!disabled && (
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={`Remove ${labelFor(v)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(v);
                  }}
                  className="rounded text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </span>
              )}
            </span>
          ))}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-20 mt-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg" role="listbox" aria-multiselectable>
          <ul className="max-h-64 overflow-y-auto py-1">
            {allOptions.map((o) => {
              const isSelected = selected.includes(o.value);
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => toggle(o.value)}
                    className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className={cn('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border', isSelected ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300')}>
                      {isSelected && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm text-slate-900">
                        {o.label}
                        {o.label !== o.value && <span className="ml-1.5 font-mono text-xs text-slate-400">{o.value}</span>}
                      </span>
                      {o.description && <span className="block text-xs text-slate-500">{o.description}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
            {allOptions.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No predefined options.</li>}
          </ul>
          {allowCustom && (
            <div className="flex gap-2 border-t border-slate-100 bg-slate-50 p-2">
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustom();
                  }
                }}
                placeholder={placeholder ?? 'Custom key'}
                spellCheck={false}
                className="h-8 flex-1 rounded-md border border-slate-300 bg-white px-2 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-slate-200"
              />
              <button
                type="button"
                onClick={addCustom}
                disabled={!custom.trim() || custom.includes(',')}
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
