import React from 'react';
import {
  BookOpen,
  Database,
  History,
  Languages,
  Loader2,
  Minimize2,
  Network,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { AgentStateSnapshot, UiLanguage } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

export type ActivePanelView = 'chat' | 'rules' | 'settings' | 'history';

interface HeaderBarProps {
  state: AgentStateSnapshot;
  activeView: ActivePanelView;
  t: Translations;
  onToggleLanguage: (next: UiLanguage) => void;
  onSetView: (view: ActivePanelView) => void;
  onNewSession: () => void;
  onCompactContext: () => void;
  onReloadGraphify: () => void;
  onIndexCodebase: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  state,
  activeView,
  t,
  onToggleLanguage,
  onSetView,
  onNewSession,
  onCompactContext,
  onReloadGraphify,
  onIndexCodebase,
}) => {
  const pct = Math.round(state.tokenUsage.utilization * 100);
  const meterColor =
    pct >= 80 ? 'bg-accent-rose' : pct >= 60 ? 'bg-accent-amber' : 'bg-accent-sky';
  const rulesSkillsCount =
    state.rules.filter((r) => r.enabled).length + state.skills.filter((s) => s.enabled).length;

  return (
    <header className="navy-glass flex flex-col gap-2 border-b border-navy-border px-3 py-2">
      {/* Top Row: Clean Brand / Workspace + Minimal Icon Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-accent-sky/30 bg-navy-900 text-accent-sky">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] font-semibold text-ink-primary">Forge</span>
              <span className="ltr-block truncate rounded bg-navy-900 px-1.5 py-0.2 font-mono text-[10px] text-ink-muted">
                {state.workspaceName}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title={state.settings.language === 'fa' ? 'Switch to English' : 'تغییر به فارسی'}
            onClick={() => onToggleLanguage(state.settings.language === 'fa' ? 'en' : 'fa')}
            className="flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10.5px] font-semibold text-ink-muted transition-colors hover:bg-navy-800 hover:text-ink-primary"
          >
            <Languages className="h-3.5 w-3.5" />
            <span>{state.settings.language === 'fa' ? 'FA' : 'EN'}</span>
          </button>

          <button
            type="button"
            title={t.rulesAndSkills}
            onClick={() => onSetView(activeView === 'rules' ? 'chat' : 'rules')}
            className={`relative rounded-lg p-1.5 transition-colors ${
              activeView === 'rules'
                ? 'bg-navy-800 text-accent-sky'
                : 'text-ink-muted hover:bg-navy-800 hover:text-ink-primary'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {rulesSkillsCount > 0 && (
              <span className="absolute top-0.5 end-0.5 h-1.5 w-1.5 rounded-full bg-accent-sky" />
            )}
          </button>

          <button
            type="button"
            title={t.newSession}
            onClick={onNewSession}
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-navy-800 hover:text-ink-primary"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={t.history}
            onClick={() => onSetView(activeView === 'history' ? 'chat' : 'history')}
            className={`rounded-lg p-1.5 transition-colors ${
              activeView === 'history'
                ? 'bg-navy-800 text-accent-sky'
                : 'text-ink-muted hover:bg-navy-800 hover:text-ink-primary'
            }`}
          >
            <History className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            title={t.settings}
            onClick={() => onSetView(activeView === 'settings' ? 'chat' : 'settings')}
            className={`rounded-lg p-1.5 transition-colors ${
              activeView === 'settings'
                ? 'bg-navy-800 text-accent-sky'
                : 'text-ink-muted hover:bg-navy-800 hover:text-ink-primary'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Slim Status Row: RAG Index + Graphify + Context Meter & Compact */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={state.ragStatus.indexing}
            onClick={onIndexCodebase}
            title={
              state.ragStatus.indexed
                ? `${t.ragTitle}: ${state.ragStatus.fileCount} files / ${state.ragStatus.chunkCount} chunks (${t.ragReindex})`
                : `${t.ragNotIndexed} — ${t.ragIndexNow}`
            }
            className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition-all ${
              state.ragStatus.indexing
                ? 'border-accent-sky/50 bg-accent-sky/15 text-accent-sky'
                : state.ragStatus.indexed
                  ? 'border-accent-emerald/30 bg-accent-emerald/10 text-accent-emerald hover:bg-accent-emerald/20'
                  : 'border-navy-border bg-navy-900 text-ink-muted hover:border-accent-sky/40 hover:text-accent-sky'
            }`}
          >
            {state.ragStatus.indexing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Database className="h-3 w-3" />
            )}
            <span className="ltr-block font-mono text-[10px]">
              {state.ragStatus.indexing
                ? `${state.ragStatus.progressPercent}%`
                : state.ragStatus.indexed
                  ? `RAG ${state.ragStatus.fileCount}f`
                  : 'Index RAG'}
            </span>
          </button>

          <button
            type="button"
            onClick={onReloadGraphify}
            title={
              state.graphifyStatus.available
                ? `${t.graphifyActive}: ${state.graphifyStatus.nodeCount} nodes · ${state.graphifyStatus.edgeCount} edges`
                : t.graphifyNotFound
            }
            className={`flex items-center gap-1 rounded-md border px-2 py-0.5 transition-colors ${
              state.graphifyStatus.available
                ? 'border-accent-violet/35 bg-accent-violet/10 text-accent-violet hover:bg-accent-violet/20'
                : 'border-navy-border bg-navy-900 text-ink-muted hover:border-navy-borderStrong hover:text-ink-secondary'
            }`}
          >
            <Network className="h-3 w-3" />
            <span className="ltr-block font-mono text-[10px]">
              {state.graphifyStatus.available ? `${state.graphifyStatus.nodeCount}n` : 'Graph'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] text-ink-muted">{pct}%</span>
          <div className="h-1.5 w-11 overflow-hidden rounded-full bg-navy-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${meterColor}`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
          <button
            type="button"
            disabled={state.isCompacting || state.messages.length < 3}
            title={t.compactNow}
            onClick={onCompactContext}
            className="flex items-center gap-1 rounded-md border border-navy-border bg-navy-900 px-1.5 py-0.5 text-[10px] text-ink-secondary transition-colors hover:border-accent-sky/50 hover:text-accent-sky disabled:opacity-35"
          >
            {state.isCompacting ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Minimize2 className="h-3 w-3" />
            )}
            <span>Compact</span>
          </button>
        </div>
      </div>

      {state.ragStatus.indexing && (
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[10px] text-accent-sky">
            <span>{t.ragIndexing}</span>
            <span className="ltr-block max-w-[160px] truncate font-mono text-ink-muted">
              {state.ragStatus.currentFile || `${state.ragStatus.progressPercent}%`}
            </span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-navy-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-accent-sky to-accent-indigo transition-all duration-200"
              style={{ width: `${Math.max(5, state.ragStatus.progressPercent)}%` }}
            />
          </div>
        </div>
      )}
    </header>
  );
};
