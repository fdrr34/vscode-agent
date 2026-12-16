import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Crosshair, Database, ListOrdered, Sparkles } from 'lucide-react';
import type { AgentStateSnapshot, OllamaModelSummary } from '../../src/shared/protocol';
import { ApprovalBanner } from './components/ApprovalBanner';
import { Composer } from './components/Composer';
import { ExecutionStepsBlock } from './components/ExecutionStepsBlock';
import { HeaderBar, type ActivePanelView } from './components/HeaderBar';
import { HistoryPanel } from './components/HistoryPanel';
import { LiveAnnotationBar } from './components/LiveAnnotationBar';
import { MessageItem } from './components/MessageItem';
import { QueuePanel } from './components/QueuePanel';
import { RulesSkillsPanel } from './components/RulesSkillsPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { getTranslations } from './i18n/translations';
import { groupChatTimeline } from './utils/groupChatTimeline';
import { onHostMessage, postToHost } from './vscodeApi';

export const App: React.FC = () => {
  const [state, setState] = useState<AgentStateSnapshot | null>(null);
  const [activeView, setActiveView] = useState<ActivePanelView>('chat');
  const [promptInput, setPromptInput] = useState('');
  const [annotationExpanded, setAnnotationExpanded] = useState(false);
  const [annotationTarget, setAnnotationTarget] = useState<{ messageId?: string; toolCallId?: string } | null>(null);
  const [mentionSuggestions, setMentionSuggestions] = useState<{ kind: 'file' | 'folder'; items: string[] } | null>(null);
  const [discoveredOllama, setDiscoveredOllama] = useState<{ baseUrl: string; models: OllamaModelSummary[]; error?: string } | null>(null);
  const [toast, setToast] = useState<{ level: 'info' | 'warning' | 'error'; message: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = onHostMessage((msg) => {
      switch (msg.type) {
        case 'stateSync': setState(msg.state); break;
        case 'streamDelta':
          setState((prev) => prev ? {
            ...prev,
            messages: prev.messages.map((m) => m.id === msg.messageId ? { ...m, content: m.content + (msg.contentDelta ?? ''), reasoning: (m.reasoning ?? '') + (msg.reasoningDelta ?? '') } : m),
          } : prev);
          break;
        case 'ollamaModelsDiscovered': setDiscoveredOllama({ baseUrl: msg.baseUrl, models: msg.models, error: msg.error }); break;
        case 'mentionSuggestions': setMentionSuggestions({ kind: msg.kind, items: msg.items }); break;
        case 'insertPromptText': setActiveView('chat'); setPromptInput((p) => (p ? `${p}\n${msg.text}` : msg.text)); break;
        case 'toast': setToast({ level: msg.level, message: msg.message }); setTimeout(() => setToast(null), 4200); break;
      }
    });
    postToHost({ type: 'ready' });
    return unsub;
  }, []);

  const language = state?.settings.language ?? 'fa';
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'fa' ? 'rtl' : 'ltr';
  }, [language]);

  useEffect(() => {
    if (activeView === 'chat') bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state?.messages.length, state?.statusText, activeView]);

  const t = useMemo(() => getTranslations(language), [language]);
  const timeline = useMemo(
    () => (state ? groupChatTimeline(state.messages, state.isRunning) : []),
    [state?.messages, state?.isRunning],
  );

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center bg-navy-950 text-accent-sky">
        <Sparkles className="h-5 w-5 animate-forge-pulse" />
      </div>
    );
  }

  const cpMap = new Map(state.checkpoints.map((c) => [c.id, c]));
  const activeProfileId = state.mode === 'plan' ? state.settings.planProfileId : state.settings.actProfileId;

  return (
    <div className="flex h-full flex-col overflow-hidden bg-navy-950 text-ink-primary">
      <HeaderBar
        state={state} activeView={activeView} t={t}
        onToggleLanguage={(next) => postToHost({ type: 'setLanguage', language: next })}
        onSetView={setActiveView}
        onNewSession={() => { postToHost({ type: 'newSession' }); setActiveView('chat'); }}
        onCompactContext={() => postToHost({ type: 'compactContextNow' })}
        onReloadGraphify={() => postToHost({ type: 'reloadGraphify' })}
        onIndexCodebase={() => postToHost({ type: 'indexCodebase' })}
      />

      {toast && (
        <div className={`animate-fade-up mx-3 mt-2 rounded-lg border px-3 py-1.5 text-[11.5px] ${toast.level === 'error' ? 'border-accent-rose/45 bg-accent-rose/15 text-accent-rose' : toast.level === 'warning' ? 'border-accent-amber/45 bg-accent-amber/15 text-accent-amber' : 'border-accent-sky/40 bg-accent-sky/10 text-ink-primary'}`}>
          {toast.message}
        </div>
      )}

      {activeView === 'rules' && (
        <RulesSkillsPanel
          rules={state.rules} skills={state.skills} t={t} onClose={() => setActiveView('chat')}
          onSaveRule={(rule) => postToHost({ type: 'saveRule', rule })}
          onToggleRule={(id, enabled) => postToHost({ type: 'toggleRule', id, enabled })}
          onDeleteRule={(id) => postToHost({ type: 'deleteRule', id })}
          onSaveSkill={(skill) => postToHost({ type: 'saveSkill', skill })}
          onToggleSkill={(id, enabled) => postToHost({ type: 'toggleSkill', id, enabled })}
          onDeleteSkill={(id) => postToHost({ type: 'deleteSkill', id })}
        />
      )}

      {activeView === 'settings' && (
        <SettingsPanel
          settings={state.settings} graphifyStatus={state.graphifyStatus} ragStatus={state.ragStatus} mcpStatuses={state.mcpStatuses}
          discoveredOllama={discoveredOllama} t={t} onClose={() => setActiveView('chat')}
          onSave={(settings, apiKeys) => postToHost({ type: 'saveSettings', settings, apiKeys })}
          onDiscoverOllama={(baseUrl) => postToHost({ type: 'discoverOllamaModels', baseUrl })}
          onRefreshMcp={() => postToHost({ type: 'refreshMcp' })}
          onReloadGraphify={() => postToHost({ type: 'reloadGraphify' })}
          onIndexCodebase={(forceRebuild) => postToHost({ type: 'indexCodebase', forceRebuild })}
          onClearRagIndex={() => postToHost({ type: 'clearRagIndex' })}
        />
      )}

      {activeView === 'history' && (
        <HistoryPanel
          sessions={state.sessions} currentSessionId={state.sessionId} t={t} onClose={() => setActiveView('chat')}
          onLoad={(sessionId) => postToHost({ type: 'loadSession', sessionId })}
          onDelete={(sessionId) => postToHost({ type: 'deleteSession', sessionId })}
        />
      )}

      {activeView === 'chat' && (
        <>
          <main className="navy-hero-glow flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {timeline.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 px-2 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent-sky/30 bg-navy-900 text-accent-sky shadow-glow">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-[15px] font-bold tracking-tight text-ink-primary">{t.emptyTitle}</h2>
                  <p className="mx-auto max-w-[280px] text-[12px] text-ink-muted">{t.emptySubtitle}</p>
                </div>

                {!state.ragStatus.indexed && !state.ragStatus.indexing && (
                  <button
                    type="button"
                    onClick={() => postToHost({ type: 'indexCodebase' })}
                    className="flex items-center gap-2 rounded-xl border border-accent-emerald/40 bg-accent-emerald/15 px-3.5 py-2 text-[12px] font-semibold text-accent-emerald transition-all hover:bg-accent-emerald/25"
                  >
                    <Database className="h-4 w-4" />
                    <span>{t.emptyIndexCta}</span>
                  </button>
                )}

                <div className="mt-1 grid w-full grid-cols-1 gap-1.5 text-start text-[11.5px] text-ink-secondary">
                  <div className="flex items-start gap-2 rounded-xl border border-navy-border bg-navy-900/75 p-2.5"><Database className="mt-0.5 h-4 w-4 shrink-0 text-accent-emerald" /><span>{t.quickTipRag}</span></div>
                  <div className="flex items-start gap-2 rounded-xl border border-navy-border bg-navy-900/75 p-2.5"><ListOrdered className="mt-0.5 h-4 w-4 shrink-0 text-accent-sky" /><span>{t.quickTipQueue}</span></div>
                  <div className="flex items-start gap-2 rounded-xl border border-navy-border bg-navy-900/75 p-2.5"><Crosshair className="mt-0.5 h-4 w-4 shrink-0 text-accent-amber" /><span>{t.quickTipAnnotate}</span></div>
                  <div className="flex items-start gap-2 rounded-xl border border-navy-border bg-navy-900/75 p-2.5"><BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-accent-violet" /><span>{t.quickTipSkills}</span></div>
                </div>
              </div>
            ) : (
              timeline.map((item) => {
                if (item.kind === 'compaction' || item.kind === 'user') {
                  return (
                    <MessageItem
                      key={item.id}
                      message={item.message}
                      checkpoint={item.message.checkpointId ? cpMap.get(item.message.checkpointId) : undefined}
                      t={t}
                      onRestoreCheckpoint={(id) => postToHost({ type: 'restoreCheckpoint', checkpointId: id })}
                      onDiffCheckpoint={(id) => postToHost({ type: 'diffCheckpoint', checkpointId: id })}
                      onAnnotateTarget={(mId, tcId) => { setAnnotationTarget({ messageId: mId, toolCallId: tcId }); setAnnotationExpanded(true); }}
                    />
                  );
                }

                // Assistant Turn: Separated Collapsible Execution Steps + Clean Final Reply
                return (
                  <div key={item.id} className="space-y-2">
                    {item.steps.length > 0 && (
                      <ExecutionStepsBlock
                        steps={item.steps}
                        isActiveTurn={item.isActiveTurn}
                        toolCount={item.toolCount}
                        editedFilesCount={item.editedFilesCount}
                        hasError={item.hasError}
                        t={t}
                        onOpenDiff={(d) => postToHost({ type: 'openDiff', ...d })}
                        onAnnotateTarget={(mId, tcId) => {
                          setAnnotationTarget({ messageId: mId, toolCallId: tcId });
                          setAnnotationExpanded(true);
                        }}
                      />
                    )}
                    {item.finalMessage && (
                      <MessageItem
                        message={item.finalMessage}
                        t={t}
                        onRestoreCheckpoint={(id) => postToHost({ type: 'restoreCheckpoint', checkpointId: id })}
                        onDiffCheckpoint={(id) => postToHost({ type: 'diffCheckpoint', checkpointId: id })}
                        onAnnotateTarget={(mId, tcId) => {
                          setAnnotationTarget({ messageId: mId, toolCallId: tcId });
                          setAnnotationExpanded(true);
                        }}
                      />
                    )}
                  </div>
                );
              })
            )}

            {(state.isRunning || state.isCompacting) && state.statusText && (
              <div className="flex items-center gap-2 rounded-xl border border-accent-sky/25 bg-navy-900/80 px-3 py-2 text-[11.5px] text-ink-secondary">
                <span className="h-2 w-2 rounded-full bg-accent-sky animate-forge-pulse" />
                <span className="truncate">{state.statusText}</span>
              </div>
            )}
            <div ref={bottomRef} />
          </main>

          {state.pendingApproval && (
            <ApprovalBanner
              request={state.pendingApproval} t={t}
              onResolve={(approved, rememberCategory, feedbackNote) => postToHost({ type: 'resolveApproval', requestId: state.pendingApproval!.id, approved, rememberCategory, feedbackNote })}
              onPreviewDiff={(d) => postToHost({ type: 'openDiff', ...d, title: `Preview Diff: ${d.filePath}` })}
            />
          )}

          <LiveAnnotationBar
            isRunning={state.isRunning} annotations={state.annotations} target={annotationTarget}
            expanded={annotationExpanded} t={t} onToggleExpanded={() => setAnnotationExpanded((v) => !v)}
            onClearTarget={() => setAnnotationTarget(null)}
            onAddAnnotation={(text, priority, targetMessageId, targetToolCallId) => postToHost({ type: 'addAnnotation', text, priority, targetMessageId, targetToolCallId })}
            onDismissAnnotation={(id) => postToHost({ type: 'dismissAnnotation', id })}
          />

          <QueuePanel
            queue={state.queue} t={t}
            onRemove={(id) => postToHost({ type: 'removeQueuedPrompt', id })}
            onMove={(id, direction) => postToHost({ type: 'moveQueuedPrompt', id, direction })}
            onClear={() => postToHost({ type: 'clearQueue' })}
          />

          <Composer
            value={promptInput} isRunning={state.isRunning} mode={state.mode}
            profiles={state.settings.profiles} activeProfileId={activeProfileId}
            discoveredOllama={discoveredOllama} skills={state.skills}
            autoRagEnabled={state.settings.rag.autoRetrieve} ragStatus={state.ragStatus}
            mentionSuggestions={mentionSuggestions} t={t} onChange={setPromptInput}
            onSend={(text, forceEnqueue) => postToHost({ type: 'sendPrompt', text, forceEnqueue })}
            onAbort={() => postToHost({ type: 'abortRun' })}
            onSetMode={(mode) => postToHost({ type: 'setMode', mode })}
            onSelectModel={(profileId, modelOverride, contextWindowOverride) =>
              postToHost({ type: 'selectActiveModel', profileId, modelOverride, contextWindowOverride })
            }
            onDiscoverOllama={(baseUrl) => postToHost({ type: 'discoverOllamaModels', baseUrl })}
            onToggleAutoRag={(enabled) => postToHost({ type: 'toggleAutoRag', enabled })}
            onOpenSettings={() => setActiveView('settings')}
            onRequestMentionSuggestions={(kind, query) => postToHost({ type: 'searchMentionSuggestions', kind, query })}
          />
        </>
      )}
    </div>
  );
};
