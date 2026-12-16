import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Database,
  GitCompare,
  MessageSquarePlus,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import type { ChatMessage, CheckpointRecord } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageItemProps {
  message: ChatMessage;
  checkpoint?: CheckpointRecord;
  t: Translations;
  onRestoreCheckpoint: (id: string) => void;
  onDiffCheckpoint: (id: string) => void;
  onAnnotateTarget: (messageId: string, toolCallId?: string) => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  checkpoint,
  t,
  onRestoreCheckpoint,
  onDiffCheckpoint,
  onAnnotateTarget,
}) => {
  const [showCompact, setShowCompact] = useState(false);
  const [showRagRefs, setShowRagRefs] = useState(false);

  if (message.role === 'system' && message.isCompactionSummary) {
    const m = message.compactionMeta;
    const saved = m ? Math.max(0, m.tokensBefore - m.tokensAfter) : 0;
    return (
      <div className="rounded-xl border border-accent-sky/30 bg-accent-sky/8 text-[11.5px]">
        <button
          type="button"
          onClick={() => setShowCompact((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-start"
        >
          <div className="flex items-center gap-1.5 font-semibold text-accent-sky">
            <Minimize2 className="h-3.5 w-3.5 shrink-0" />
            <span>{t.compactionCardTitle}</span>
            {m && (
              <span className="ltr-block rounded-md bg-navy-950/90 px-1.5 py-0.5 font-mono text-[10px] text-accent-emerald">
                {m.method.toUpperCase()} · -{saved} tok
              </span>
            )}
          </div>
          {showCompact ? (
            <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
          )}
        </button>
        {showCompact && (
          <div className="border-t border-accent-sky/20 px-3 py-2.5 text-ink-primary/90">
            <MarkdownRenderer content={message.content} t={t} />
          </div>
        )}
      </div>
    );
  }

  if (message.role === 'user') {
    return (
      <div className="space-y-1.5">
        <div className="rounded-xl border border-accent-indigo/30 bg-navy-850/90 px-3.5 py-2.5 shadow-sm">
          <div dir="auto" className="bidi-prose whitespace-pre-wrap text-[13px] text-ink-primary">
            {message.content}
          </div>

          {message.ragReferences && message.ragReferences.length > 0 && (
            <div className="mt-2 border-t border-navy-border pt-1.5">
              <button
                type="button"
                onClick={() => setShowRagRefs((v) => !v)}
                className="flex items-center gap-1.5 text-[10.5px] text-accent-emerald/90 hover:text-accent-emerald"
              >
                <Database className="h-3 w-3" />
                <span>
                  {t.ragSourcesRetrieved} ({message.ragReferences.length})
                </span>
                {showRagRefs ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              </button>
              {showRagRefs && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {message.ragReferences.map((ref, idx) => (
                    <span
                      key={`${ref.filePath}-${ref.startLine}-${idx}`}
                      className="ltr-block rounded-md border border-accent-emerald/25 bg-navy-950/90 px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary"
                    >
                      {ref.filePath}:{ref.startLine}-{ref.endLine}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {checkpoint && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-navy-border bg-navy-900/50 px-2.5 py-1 text-[10.5px] text-ink-muted">
            <span className="truncate">
              {t.checkpointLabel}: <span className="text-ink-secondary">{checkpoint.label}</span>
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onDiffCheckpoint(checkpoint.id)}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-navy-800 hover:text-ink-primary"
              >
                <GitCompare className="h-3 w-3" />
                <span>{t.diffCheckpoint}</span>
              </button>
              <button
                type="button"
                onClick={() => onRestoreCheckpoint(checkpoint.id)}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-accent-amber transition-colors hover:bg-accent-amber/15"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.restoreCheckpoint}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Clean Final Assistant Chat Reply
  return (
    <div className="group space-y-2 rounded-xl border border-navy-border bg-navy-900/90 px-3.5 py-3">
      <MarkdownRenderer content={message.content} t={t} />
      <div className="flex items-center justify-between pt-0.5 text-[10.5px] text-ink-muted">
        {message.modelUsed ? (
          <span className="ltr-block rounded bg-navy-950 px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted/80">
            {message.modelUsed}
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => onAnnotateTarget(message.id)}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 opacity-65 transition-all hover:bg-navy-800 hover:text-accent-sky group-hover:opacity-100"
        >
          <MessageSquarePlus className="h-3 w-3" />
          <span>{t.annotateThisStep}</span>
        </button>
      </div>
    </div>
  );
};
