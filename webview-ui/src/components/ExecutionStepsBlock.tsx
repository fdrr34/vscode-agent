import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Database,
  FileDiff,
  Layers,
  Loader2,
  MessageSquarePlus,
  Network,
  ShieldAlert,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { FileDiffSummary, ToolCallRecord } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';
import type { ExecutionStepEntry } from '../utils/groupChatTimeline';

interface ExecutionStepsBlockProps {
  steps: ExecutionStepEntry[];
  isActiveTurn: boolean;
  toolCount: number;
  editedFilesCount: number;
  hasError: boolean;
  t: Translations;
  onOpenDiff: (diff: FileDiffSummary) => void;
  onAnnotateTarget: (messageId: string, toolCallId?: string) => void;
}

const SingleToolRow: React.FC<{
  tc: ToolCallRecord;
  messageId: string;
  t: Translations;
  onOpenDiff: (d: FileDiffSummary) => void;
  onAnnotateTarget: (m: string, tc?: string) => void;
}> = ({ tc, messageId, t, onOpenDiff, onAnnotateTarget }) => {
  const [open, setOpen] = useState(tc.status === 'failed');

  const statusIcon = {
    pending_approval: <ShieldAlert className="h-3.5 w-3.5 text-accent-amber" />,
    running: <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-sky" />,
    completed: <CheckCircle2 className="h-3.5 w-3.5 text-accent-emerald" />,
    failed: <AlertCircle className="h-3.5 w-3.5 text-accent-rose" />,
    denied: <ShieldAlert className="h-3.5 w-3.5 text-ink-muted" />,
  }[tc.status];

  const argSummary =
    typeof tc.args.path === 'string'
      ? tc.args.path
      : typeof tc.args.command === 'string'
        ? tc.args.command
        : typeof tc.args.query === 'string'
          ? tc.args.query
          : typeof tc.args.slug === 'string'
            ? `/${tc.args.slug}`
            : '';

  const toolIcon =
    tc.name === 'run_command' ? (
      <Terminal className="h-3 w-3 shrink-0 text-accent-amber/80" />
    ) : tc.name === 'rag_search' ? (
      <Database className="h-3 w-3 shrink-0 text-accent-emerald/90" />
    ) : tc.name.startsWith('graphify_') ? (
      <Network className="h-3 w-3 shrink-0 text-accent-violet/90" />
    ) : (
      <Wrench className="h-3 w-3 shrink-0 text-accent-sky/80" />
    );

  return (
    <div className="overflow-hidden rounded-lg border border-navy-border bg-navy-950/90 text-[11.5px]">
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-start"
        >
          {open ? (
            <ChevronDown className="h-3 w-3 shrink-0 text-ink-muted" />
          ) : (
            <ChevronRight className="h-3 w-3 shrink-0 text-ink-muted" />
          )}
          {toolIcon}
          <span className="ltr-block font-mono text-[11px] font-medium text-ink-primary">
            {tc.name}
          </span>
          {argSummary && (
            <span className="ltr-block truncate font-mono text-[10.5px] text-ink-muted">
              {argSummary}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {tc.diff && (
            <button
              type="button"
              onClick={() => onOpenDiff(tc.diff!)}
              className="flex items-center gap-1 rounded border border-navy-borderStrong bg-navy-850 px-1.5 py-0.5 text-[10px] hover:border-accent-sky/50"
            >
              <FileDiff className="h-3 w-3 text-accent-sky" />
              <span className="ltr-block font-mono">
                <span className="text-accent-emerald">+{tc.diff.addedLines}</span>/
                <span className="text-accent-rose">-{tc.diff.removedLines}</span>
              </span>
            </button>
          )}
          <button
            type="button"
            title={t.annotateThisStep}
            onClick={() => onAnnotateTarget(messageId, tc.id)}
            className="rounded p-0.5 text-ink-muted hover:bg-navy-800 hover:text-accent-sky"
          >
            <MessageSquarePlus className="h-3 w-3" />
          </button>
          {statusIcon}
        </div>
      </div>

      {open && (
        <div className="ltr-block space-y-1.5 border-t border-navy-border bg-black/50 p-2.5 font-mono text-[10.5px]">
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap text-ink-secondary">
            {JSON.stringify(tc.args, null, 2)}
          </pre>
          {tc.error && (
            <div className="rounded border border-accent-rose/40 bg-accent-rose/10 p-1.5 text-accent-rose">
              {tc.error}
            </div>
          )}
          {tc.output && (
            <pre className="max-h-52 overflow-auto whitespace-pre-wrap text-ink-primary/80">
              {tc.output}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export const ExecutionStepsBlock: React.FC<ExecutionStepsBlockProps> = ({
  steps,
  isActiveTurn,
  toolCount,
  editedFilesCount,
  hasError,
  t,
  onOpenDiff,
  onAnnotateTarget,
}) => {
  // Automatically expand while actively running, then auto-collapse cleanly when finished
  const [expanded, setExpanded] = useState(isActiveTurn);
  const [userToggled, setUserToggled] = useState(false);

  useEffect(() => {
    if (!userToggled) {
      setExpanded(isActiveTurn);
    }
  }, [isActiveTurn, userToggled]);

  if (steps.length === 0) return null;

  const runningTool = [...steps]
    .reverse()
    .find((s) => s.kind === 'tool' && s.toolCall?.status === 'running')?.toolCall;

  // Quick diffs surfaced directly in the collapsed summary bar for 1-click access
  const diffs = steps
    .filter((s) => s.kind === 'tool' && s.toolCall?.diff)
    .map((s) => s.toolCall!.diff!);

  const summaryBits: string[] = [];
  if (toolCount > 0) summaryBits.push(`${toolCount} ${t.toolsExecutedLabel}`);
  if (editedFilesCount > 0) summaryBits.push(`${editedFilesCount} ${t.filesEditedLabel}`);
  if (toolCount === 0 && steps.some((s) => s.kind === 'reasoning')) summaryBits.push(t.reasoningLabel);

  return (
    <div
      className={`overflow-hidden rounded-xl border transition-colors ${
        isActiveTurn
          ? 'border-accent-sky/35 bg-navy-900/80'
          : hasError
            ? 'border-accent-rose/30 bg-navy-900/50'
            : 'border-navy-border bg-navy-900/45'
      }`}
    >
      {/* Compact Collapsible Summary Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => {
            setUserToggled(true);
            setExpanded((v) => !v);
          }}
          className="flex min-w-0 flex-1 items-center gap-2 text-start text-[11.5px]"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          )}

          {isActiveTurn ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent-sky" />
          ) : hasError ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-accent-rose" />
          ) : (
            <Layers className="h-3.5 w-3.5 shrink-0 text-accent-sky/80" />
          )}

          <span className="font-medium text-ink-secondary">
            {isActiveTurn
              ? runningTool
                ? `${t.executionStepsRunning} (${runningTool.name})`
                : t.executionStepsRunning
              : t.executionStepsTitle}
          </span>

          {summaryBits.length > 0 && (
            <span className="truncate rounded-md bg-navy-950/90 px-1.5 py-0.5 text-[10px] text-ink-muted">
              {summaryBits.join(' · ')}
            </span>
          )}
        </button>

        {/* Quick Diff Badge when collapsed */}
        {!expanded && diffs.length > 0 && (
          <button
            type="button"
            onClick={() => onOpenDiff(diffs[diffs.length - 1])}
            className="flex shrink-0 items-center gap-1 rounded-md border border-navy-borderStrong bg-navy-850 px-1.5 py-0.5 text-[10px] text-accent-sky hover:border-accent-sky/50"
          >
            <FileDiff className="h-3 w-3" />
            <span>Diff</span>
          </button>
        )}
      </div>

      {/* Expanded Step-by-Step Trace */}
      {expanded && (
        <div className="space-y-1.5 border-t border-navy-border bg-navy-950/60 p-2.5">
          {steps.map((entry, idx) => {
            if (entry.kind === 'tool' && entry.toolCall) {
              return (
                <SingleToolRow
                  key={`${entry.toolCall.id}-${idx}`}
                  tc={entry.toolCall}
                  messageId={entry.messageId}
                  t={t}
                  onOpenDiff={onOpenDiff}
                  onAnnotateTarget={onAnnotateTarget}
                />
              );
            }

            if (entry.kind === 'reasoning' && entry.text) {
              return (
                <details
                  key={`reason-${idx}`}
                  className="rounded-lg border border-navy-border bg-navy-900/70 text-[11px]"
                >
                  <summary className="flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-ink-muted hover:text-ink-primary">
                    <Brain className="h-3 w-3 text-accent-violet" />
                    <span>{t.reasoningLabel}</span>
                  </summary>
                  <div
                    dir="auto"
                    className="bidi-prose max-h-48 overflow-auto border-t border-navy-border px-2.5 py-2 text-ink-muted whitespace-pre-wrap"
                  >
                    {entry.text}
                  </div>
                </details>
              );
            }

            if (entry.kind === 'annotation' && entry.text) {
              return (
                <div
                  key={`ann-${idx}`}
                  className="flex items-start gap-1.5 rounded-lg border border-accent-amber/35 bg-accent-amber/10 px-2.5 py-1.5 text-[11px] text-accent-amber"
                >
                  <Crosshair className="mt-0.5 h-3 w-3 shrink-0" />
                  <div dir="auto" className="bidi-prose whitespace-pre-wrap">
                    {entry.text}
                  </div>
                </div>
              );
            }

            if (entry.kind === 'note' && entry.text) {
              return (
                <div
                  key={`note-${idx}`}
                  dir="auto"
                  className="bidi-prose rounded-lg border border-navy-border/60 bg-navy-900/40 px-2.5 py-1.5 text-[11.5px] text-ink-muted whitespace-pre-wrap"
                >
                  {entry.text}
                </div>
              );
            }

            return null;
          })}
        </div>
      )}
    </div>
  );
};
