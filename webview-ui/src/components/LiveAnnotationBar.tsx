import React, { useState } from 'react';
import { CheckCircle2, Clock, CornerDownRight, Crosshair, Flame, MessageSquarePlus, X } from 'lucide-react';
import type { LiveAnnotation } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

export const LiveAnnotationBar: React.FC<{
  isRunning: boolean; annotations: LiveAnnotation[]; target: { messageId?: string; toolCallId?: string } | null;
  expanded: boolean; t: Translations; onToggleExpanded: () => void; onClearTarget: () => void;
  onAddAnnotation: (text: string, priority: 'next-step' | 'interrupt', msgId?: string, tcId?: string) => void;
  onDismissAnnotation: (id: string) => void;
}> = ({ isRunning, annotations, target, expanded, t, onToggleExpanded, onClearTarget, onAddAnnotation, onDismissAnnotation }) => {
  const [text, setText] = useState('');
  const pending = annotations.filter((a) => a.status === 'pending');
  const recent = annotations.filter((a) => a.status === 'applied').slice(-2);
  const submit = (priority: 'next-step' | 'interrupt') => { if (!text.trim()) return; onAddAnnotation(text.trim(), priority, target?.messageId, target?.toolCallId); setText(''); if (target) onClearTarget(); };

  if (!expanded && !isRunning && !target && !pending.length) {
    return (
      <div className="mx-3 mb-1.5 flex items-center">
        <button type="button" onClick={onToggleExpanded} className="flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] text-ink-muted transition-colors hover:bg-navy-800 hover:text-accent-sky">
          <MessageSquarePlus className="h-3.5 w-3.5" /><span>{t.annotationBarTitle}</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`animate-fade-up mx-3 mb-2 rounded-xl border px-3 py-2.5 ${isRunning ? 'border-accent-sky/45 bg-navy-900/95 shadow-glow' : 'border-navy-border bg-navy-900/80'}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-accent-sky">
          <Crosshair className="h-3.5 w-3.5" /><span>{t.annotationBarTitle}</span>
          {pending.length > 0 && <span className="rounded-full bg-accent-sky/20 px-1.5 text-[10px]">{pending.length}</span>}
        </div>
        {!isRunning && !target && !pending.length && <button type="button" onClick={onToggleExpanded} className="rounded p-0.5 text-ink-muted hover:text-ink-primary"><X className="h-3.5 w-3.5" /></button>}
      </div>
      {target && (
        <div className="mb-1.5 flex items-center justify-between rounded-lg bg-navy-800 px-2 py-1 text-[10.5px]">
          <span className="ltr-block truncate font-mono text-ink-secondary">Target: {target.toolCallId ? `Tool #${target.toolCallId}` : `Message #${target.messageId}`}</span>
          <button type="button" onClick={onClearTarget} className="text-ink-muted hover:text-accent-rose">{t.clearTarget}</button>
        </div>
      )}
      {(pending.length > 0 || recent.length > 0) && (
        <div className="mb-2 space-y-1">
          {pending.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-accent-amber/35 bg-accent-amber/10 px-2 py-1 text-[11px]">
              <div className="flex min-w-0 items-center gap-1.5"><Clock className="h-3 w-3 shrink-0 text-accent-amber" /><span dir="auto" className="bidi-prose truncate">{a.text}</span></div>
              <div className="flex shrink-0 items-center gap-1"><span className="rounded bg-accent-amber/20 px-1 text-[9.5px] text-accent-amber">{t.annotationPending}</span><button type="button" onClick={() => onDismissAnnotation(a.id)} className="text-ink-muted hover:text-accent-rose"><X className="h-3 w-3" /></button></div>
            </div>
          ))}
          {recent.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-accent-emerald/25 bg-accent-emerald/10 px-2 py-0.5 text-[10.5px] opacity-85">
              <div className="flex min-w-0 items-center gap-1.5"><CheckCircle2 className="h-3 w-3 shrink-0 text-accent-emerald" /><span dir="auto" className="bidi-prose truncate">{a.text}</span></div>
              <span className="shrink-0 text-[9.5px] text-accent-emerald">{t.annotationApplied}</span>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-1.5">
        <input type="text" dir="auto" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(e.ctrlKey || e.metaKey ? 'interrupt' : 'next-step'); } }} placeholder={t.annotationPlaceholder} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950/90 px-2.5 py-1.5 text-[12px] text-ink-primary placeholder:text-ink-muted focus:border-accent-sky focus:outline-none" />
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={!text.trim()} onClick={() => submit('next-step')} className="flex items-center gap-1 rounded-lg border border-navy-borderStrong bg-navy-800 px-2.5 py-1 text-[11px] font-medium text-ink-primary transition-colors hover:bg-navy-750 disabled:opacity-35"><CornerDownRight className="h-3 w-3 text-accent-sky" /><span>{t.annotationNextStep}</span></button>
          {isRunning && <button type="button" disabled={!text.trim()} onClick={() => submit('interrupt')} className="flex items-center gap-1 rounded-lg border border-accent-amber/40 bg-accent-amber/15 px-2.5 py-1 text-[11px] font-medium text-accent-amber transition-colors hover:bg-accent-amber/25 disabled:opacity-35"><Flame className="h-3 w-3" /><span>{t.annotationInterrupt}</span></button>}
        </div>
      </div>
    </div>
  );
};
