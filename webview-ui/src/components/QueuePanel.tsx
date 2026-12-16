import React from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Trash2, X } from 'lucide-react';
import type { QueuedPrompt } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

export const QueuePanel: React.FC<{
  queue: QueuedPrompt[]; t: Translations; onRemove: (id: string) => void;
  onMove: (id: string, dir: 'up' | 'down') => void; onClear: () => void;
}> = ({ queue, t, onRemove, onMove, onClear }) => {
  if (!queue.length) return null;
  return (
    <div className="animate-fade-up mx-3 mb-2 rounded-xl border border-navy-borderStrong bg-navy-900/90 p-2.5">
      <div className="mb-1.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-primary">
          <ListOrdered className="h-3.5 w-3.5 text-accent-sky" /><span>{t.queueTitle}</span>
          <span className="rounded-full bg-accent-sky/20 px-1.5 text-[10px] text-accent-sky">{queue.length}</span>
        </div>
        <button type="button" onClick={onClear} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-ink-muted hover:bg-navy-800 hover:text-accent-rose"><Trash2 className="h-3 w-3" /><span>{t.clearQueue}</span></button>
      </div>
      <div className="max-h-32 space-y-1 overflow-y-auto">
        {queue.map((item, idx) => (
          <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-navy-border bg-navy-950/75 px-2.5 py-1.5 text-[11.5px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="ltr-block shrink-0 rounded bg-accent-indigo/25 px-1.5 font-mono text-[10px] font-bold text-accent-sky">#{idx + 1}</span>
              <span dir="auto" className="bidi-prose truncate text-ink-primary">{item.text}</span>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button type="button" disabled={idx === 0} onClick={() => onMove(item.id, 'up')} className="rounded p-0.5 text-ink-muted hover:text-ink-primary disabled:opacity-30"><ArrowUp className="h-3 w-3" /></button>
              <button type="button" disabled={idx === queue.length - 1} onClick={() => onMove(item.id, 'down')} className="rounded p-0.5 text-ink-muted hover:text-ink-primary disabled:opacity-30"><ArrowDown className="h-3 w-3" /></button>
              <button type="button" onClick={() => onRemove(item.id)} className="rounded p-0.5 text-ink-muted hover:text-accent-rose"><X className="h-3 w-3" /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
