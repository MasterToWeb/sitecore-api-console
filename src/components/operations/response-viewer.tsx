'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Badge, Card } from '@/components/ui/misc';
import type { ExecuteResponse } from '@/lib/types';
import { formatDuration } from '@/lib/utils';

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : label}
    </button>
  );
}

export function ResponseViewer({ response }: { response: ExecuteResponse }) {
  const text = typeof response.body === 'string' ? response.body : JSON.stringify(response.body, null, 2);
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
        <h3 className="font-semibold text-slate-900">Response</h3>
        <Badge tone={response.ok ? 'green' : 'red'}>
          {response.status} {response.statusText}
        </Badge>
        <span className="text-xs text-slate-500">{formatDuration(response.durationMs)}</span>
        <span className="ml-auto">
          <CopyButton text={text ?? ''} />
        </span>
      </div>
      <p className="truncate border-b border-slate-100 px-5 py-2 font-mono text-xs text-slate-500" title={response.url}>
        {response.method} {response.url}
      </p>
      <pre className="max-h-[28rem] overflow-auto px-5 py-4 font-mono text-xs leading-relaxed text-slate-800">{text || '(empty response)'}</pre>
    </Card>
  );
}
