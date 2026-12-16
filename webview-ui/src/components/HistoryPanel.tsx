import React from 'react';
import { ArrowLeft, MessageSquare, Trash2 } from 'lucide-react';
import type { SessionSummary } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

export const HistoryPanel: React.FC<{
  sessions: SessionSummary[]; currentSessionId: string; t: Translations;
  onClose: () => void; onLoad: (id: string) => void; onDelete: (id: string) => void;
}> = ({ sessions, currentSessionId, t, onClose, onLoad, onDelete }) => (
  <div className="flex flex-1 flex-col overflow-hidden bg-navy-950">
    <div className="flex items-center justify-between border-b border-navy-border bg-navy-900/70 px-3 py-2">
      <button type="button" onClick={onClose} className="flex items-center gap-1.5 text-[12px] text-ink-muted hover:text-ink-primary"><ArrowLeft className="h-4 w-4" /><span>{t.backToChat}</span></button>
      <span className="text-[12px] font-semibold text-ink-primary">{t.historyTitle}</span>
    </div>
    <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
      {!sessions.length ? <div className="py-10 text-center text-[12px] text-ink-muted">{t.noSessions}</div> : sessions.map((s) => (
        <div key={s.id} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${s.id === currentSessionId ? 'border-accent-sky/50 bg-accent-sky/10' : 'border-navy-border bg-navy-900/70 hover:bg-navy-850'}`}>
          <button type="button" onClick={() => { onLoad(s.id); onClose(); }} className="flex min-w-0 flex-1 flex-col text-start">
            <span dir="auto" className="bidi-prose truncate text-[12.5px] font-medium text-ink-primary">{s.title}</span>
            <span className="mt-0.5 flex items-center gap-1 text-[10.5px] text-ink-muted"><MessageSquare className="h-3 w-3" />{s.messageCount} {t.messagesCount} · {new Date(s.updatedAt).toLocaleString()}</span>
          </button>
          <button type="button" onClick={() => onDelete(s.id)} className="rounded-lg p-1 text-ink-muted hover:bg-navy-800 hover:text-accent-rose"><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ))}
    </div>
  </div>
);
