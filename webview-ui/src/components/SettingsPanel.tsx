import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Database,
  Loader2,
  Network,
  Plus,
  RefreshCw,
  Save,
  Server,
  Shield,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ExtensionSettings,
  GraphifyStatus,
  McpServerConfig,
  McpServerStatus,
  OllamaModelSummary,
  ProviderProfile,
  RagEmbeddingMode,
  RagIndexStatus,
} from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

interface SettingsPanelProps {
  settings: ExtensionSettings;
  graphifyStatus: GraphifyStatus;
  ragStatus: RagIndexStatus;
  mcpStatuses: McpServerStatus[];
  discoveredOllama: { baseUrl: string; models: OllamaModelSummary[]; error?: string } | null;
  t: Translations;
  onClose: () => void;
  onSave: (settings: ExtensionSettings, apiKeys: Record<string, string>) => void;
  onDiscoverOllama: (baseUrl: string) => void;
  onRefreshMcp: () => void;
  onReloadGraphify: () => void;
  onIndexCodebase: (forceRebuild?: boolean) => void;
  onClearRagIndex: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  graphifyStatus,
  ragStatus,
  mcpStatuses,
  discoveredOllama,
  t,
  onClose,
  onSave,
  onDiscoverOllama,
  onRefreshMcp,
  onReloadGraphify,
  onIndexCodebase,
  onClearRagIndex,
}) => {
  const [draft, setDraft] = useState<ExtensionSettings>(() => JSON.parse(JSON.stringify(settings)) as ExtensionSettings);
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'providers' | 'routing' | 'safety' | 'mcp'>('providers');
  const [scanning, setScanning] = useState(false);

  const updProf = (id: string, patch: Partial<ProviderProfile>) =>
    setDraft((p) => ({ ...p, profiles: p.profiles.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const addProf = () =>
    setDraft((p) => ({
      ...p,
      profiles: [
        ...p.profiles,
        {
          id: `prof_${Date.now().toString(36)}`,
          name: 'OpenAI-Compatible',
          kind: 'openai-compatible',
          baseUrl: 'https://openrouter.ai/api/v1',
          model: 'anthropic/claude-sonnet-4',
          contextWindow: 128000,
          maxOutputTokens: 8192,
          temperature: 0.2,
          toolCallProtocol: 'auto',
        },
      ],
    }));
  const delProf = (id: string) => {
    if (draft.profiles.length <= 1) return;
    setDraft((p) => {
      const rem = p.profiles.filter((x) => x.id !== id);
      return { ...p, profiles: rem, planProfileId: p.planProfileId === id ? rem[0].id : p.planProfileId, actProfileId: p.actProfileId === id ? rem[0].id : p.actProfileId };
    });
  };
  const addMcp = () =>
    setDraft((p) => ({
      ...p,
      mcpServers: [...p.mcpServers, { id: `mcp_${Date.now().toString(36)}`, name: 'filesystem', enabled: true, transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '.'] }],
    }));
  const updMcp = (id: string, patch: Partial<McpServerConfig>) =>
    setDraft((p) => ({ ...p, mcpServers: p.mcpServers.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const delMcp = (id: string) =>
    setDraft((p) => ({ ...p, mcpServers: p.mcpServers.filter((s) => s.id !== id) }));

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-navy-950">
      <div className="flex items-center justify-between border-b border-navy-border bg-navy-900/70 px-3 py-2">
        <button type="button" onClick={onClose} className="flex items-center gap-1.5 text-[12px] text-ink-muted hover:text-ink-primary"><ArrowLeft className="h-4 w-4" /><span>{t.backToChat}</span></button>
        <button type="button" onClick={() => onSave(draft, apiKeys)} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-accent-sky to-accent-indigo px-3 py-1 text-[11.5px] font-semibold text-navy-950 hover:brightness-110"><Save className="h-3.5 w-3.5" /><span>{t.saveSettings}</span></button>
      </div>

      <div className="grid grid-cols-4 border-b border-navy-border bg-navy-900/40 text-[10.5px]">
        {([
          { id: 'providers', label: t.providersTab, icon: Cpu },
          { id: 'routing', label: t.routingTab, icon: Database },
          { id: 'safety', label: t.safetyTab, icon: Shield },
          { id: 'mcp', label: t.mcpTab, icon: Server },
        ] as const).map((x) => {
          const Icon = x.icon;
          return (
            <button key={x.id} type="button" onClick={() => setTab(x.id)} className={`flex flex-col items-center gap-0.5 border-b-2 py-2 transition-colors ${tab === x.id ? 'border-accent-sky font-semibold text-accent-sky' : 'border-transparent text-ink-muted hover:text-ink-primary'}`}>
              <Icon className="h-3.5 w-3.5" /><span className="truncate px-1">{x.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-[12px]">
        {tab === 'providers' && (
          <>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-ink-primary">{t.providersTab}</h3>
              <button type="button" onClick={addProf} className="flex items-center gap-1 rounded-lg border border-navy-borderStrong bg-navy-800 px-2.5 py-1 text-[11px] text-ink-primary hover:border-accent-sky/50"><Plus className="h-3.5 w-3.5 text-accent-sky" /><span>{t.addProfile}</span></button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-navy-border bg-navy-900/75 p-2.5">
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink-muted">{t.planModelProfile}</span>
                <select value={draft.planProfileId} onChange={(e) => setDraft((p) => ({ ...p, planProfileId: e.target.value }))} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 text-[11px]">
                  {draft.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-ink-muted">{t.actModelProfile}</span>
                <select value={draft.actProfileId} onChange={(e) => setDraft((p) => ({ ...p, actProfileId: e.target.value }))} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 text-[11px]">
                  {draft.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            </div>

            {draft.profiles.map((p) => (
              <div key={p.id} className="space-y-2 rounded-xl border border-navy-border bg-navy-900/75 p-3">
                <div className="flex items-center gap-2">
                  <input type="text" value={p.name} onChange={(e) => updProf(p.id, { name: e.target.value })} className="flex-1 rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1 font-semibold" />
                  {draft.profiles.length > 1 && <button type="button" onClick={() => delProf(p.id)} className="rounded p-1 text-ink-muted hover:text-accent-rose"><Trash2 className="h-4 w-4" /></button>}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.providerType}</span>
                    <select value={p.kind} onChange={(e) => updProf(p.id, { kind: e.target.value as ProviderProfile['kind'], baseUrl: e.target.value === 'ollama' ? 'http://localhost:11434' : 'https://api.openai.com/v1' })} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1">
                      <option value="openai-compatible">OpenAI-Compatible API</option>
                      <option value="ollama">Ollama (Native Local)</option>
                    </select>
                  </label>
                  <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.toolProtocol}</span>
                    <select value={p.toolCallProtocol} onChange={(e) => updProf(p.id, { toolCallProtocol: e.target.value as ProviderProfile['toolCallProtocol'] })} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1">
                      <option value="auto">Auto (Native + XML)</option>
                      <option value="native">Native Tools</option>
                      <option value="xml-fallback">XML Fallback</option>
                    </select>
                  </label>
                </div>
                <label className="block space-y-1"><span className="text-[10.5px] text-ink-muted">{t.baseUrl}</span><input type="text" dir="ltr" value={p.baseUrl} onChange={(e) => updProf(p.id, { baseUrl: e.target.value })} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1 font-mono text-[11.5px]" /></label>
                {p.kind === 'ollama' && (
                  <div className="space-y-1.5 rounded-lg border border-navy-border bg-navy-950/70 p-2">
                    <button type="button" onClick={() => { setScanning(true); onDiscoverOllama(p.baseUrl); setTimeout(() => setScanning(false), 1800); }} className="flex items-center gap-1.5 rounded-md border border-navy-borderStrong bg-navy-800 px-2 py-1 text-[11px] text-accent-emerald hover:bg-navy-750">
                      <RefreshCw className={`h-3 w-3 ${scanning ? 'animate-spin' : ''}`} /><span>{scanning ? t.discovering : t.discoverOllama}</span>
                    </button>
                    {discoveredOllama?.error && <div className="ltr-block text-[11px] text-accent-rose">{discoveredOllama.error}</div>}
                    {discoveredOllama?.models.length ? (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {discoveredOllama.models.map((m) => (
                          <button key={m.name} type="button" onClick={() => updProf(p.id, { model: m.name, contextWindow: m.contextWindow ?? p.contextWindow })} className={`ltr-block rounded-md border px-2 py-0.5 font-mono text-[10.5px] ${p.model === m.name ? 'border-accent-emerald bg-accent-emerald/15 text-accent-emerald' : 'border-navy-border bg-navy-900 text-ink-muted hover:text-ink-primary'}`}>
                            {m.name}{m.contextWindow ? ` (${Math.round(m.contextWindow / 1024)}k)` : ''}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
                <label className="block space-y-1"><span className="text-[10.5px] text-ink-muted">{t.modelName}</span><input type="text" dir="ltr" value={p.model} onChange={(e) => updProf(p.id, { model: e.target.value })} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1 font-mono text-[11.5px]" /></label>
                {p.kind === 'openai-compatible' && (
                  <label className="block space-y-1"><span className="text-[10.5px] text-ink-muted">{t.apiKey}</span><input type="password" dir="ltr" value={apiKeys[p.id] ?? ''} onChange={(e) => setApiKeys((k) => ({ ...k, [p.id]: e.target.value }))} placeholder={p.hasApiKey ? '••••••••' : 'sk-...'} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1 font-mono text-[11.5px]" />{p.hasApiKey && <span className="block text-[10.5px] text-accent-emerald">{t.apiKeySavedHint}</span>}</label>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1"><span className="text-[10px] text-ink-muted">{t.contextWindow}</span><input type="number" min={4096} step={4096} value={p.contextWindow} onChange={(e) => updProf(p.id, { contextWindow: Number(e.target.value) || 32768 })} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
                  <label className="space-y-1"><span className="text-[10px] text-ink-muted">{t.maxOutputTokens}</span><input type="number" min={512} step={512} value={p.maxOutputTokens} onChange={(e) => updProf(p.id, { maxOutputTokens: Number(e.target.value) || 4096 })} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
                  <label className="space-y-1"><span className="text-[10px] text-ink-muted">{t.temperature}</span><input type="number" min={0} max={2} step={0.1} value={p.temperature} onChange={(e) => updProf(p.id, { temperature: Number(e.target.value) || 0 })} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
                </div>
                {p.kind === 'ollama' && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" checked={Boolean(p.ollamaThink)} onChange={(e) => updProf(p.id, { ollamaThink: e.target.checked })} /><span>{t.ollamaThink}</span></label>
                    <input type="text" dir="ltr" value={p.ollamaKeepAlive ?? '15m'} onChange={(e) => updProf(p.id, { ollamaKeepAlive: e.target.value })} title={t.ollamaKeepAlive} className="ltr-block w-20 rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-0.5 font-mono text-[11px]" />
                  </div>
                )}
              </div>
            ))}
          </>
        )}

        {tab === 'routing' && (
          <div className="space-y-3">
            {/* Codebase RAG Indexing Card */}
            <div className="space-y-2.5 rounded-xl border border-navy-border bg-navy-900/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-ink-primary">
                  <Database className="h-4 w-4 text-accent-emerald" />
                  <span>{t.ragTitle}</span>
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" disabled={ragStatus.indexing} onClick={() => onIndexCodebase(false)} className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-accent-emerald to-accent-sky px-2.5 py-1 text-[11px] font-semibold text-navy-950 disabled:opacity-40">
                    {ragStatus.indexing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                    <span>{ragStatus.indexed ? t.ragReindex : t.ragIndexNow}</span>
                  </button>
                  {ragStatus.indexed && (
                    <button type="button" onClick={onClearRagIndex} title={t.ragClear} className="rounded-lg border border-navy-borderStrong bg-navy-950 p-1 text-ink-muted hover:text-accent-rose">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${ragStatus.indexed ? 'border-accent-emerald/30 bg-accent-emerald/10 text-accent-emerald' : 'border-navy-border bg-navy-950/70 text-ink-muted'}`}>
                {ragStatus.indexing
                  ? `${t.ragIndexing} (${ragStatus.progressPercent}%)`
                  : ragStatus.indexed
                    ? `${ragStatus.fileCount} files · ${ragStatus.chunkCount} chunks · ${ragStatus.hasVectors ? 'Hybrid Vector + BM25' : 'Code-Aware BM25'}`
                    : t.ragNotIndexed}
                {ragStatus.error && <div className="mt-1 text-accent-amber">{ragStatus.error}</div>}
              </div>

              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.rag.autoRetrieve} onChange={(e) => setDraft((p) => ({ ...p, rag: { ...p.rag, autoRetrieve: e.target.checked } }))} /><span>{t.ragAutoHint}</span></label>

              <label className="block space-y-1">
                <span className="text-[11px] text-ink-muted">{t.ragEmbeddingMode}</span>
                <select value={draft.rag.embeddingMode} onChange={(e) => setDraft((p) => ({ ...p, rag: { ...p.rag, embeddingMode: e.target.value as RagEmbeddingMode, embeddingBaseUrl: e.target.value === 'ollama' ? 'http://localhost:11434' : 'https://api.openai.com/v1', embeddingModel: e.target.value === 'ollama' ? 'nomic-embed-text' : 'text-embedding-3-small' } }))} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1.5">
                  <option value="bm25-only">Local Fast Code-Aware BM25 (Zero-Setup)</option>
                  <option value="ollama">Hybrid: Ollama Vector Embeddings + BM25</option>
                  <option value="openai-compatible">Hybrid: OpenAI-Compatible Embeddings + BM25</option>
                </select>
              </label>

              {draft.rag.embeddingMode !== 'bm25-only' && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.ragEmbeddingUrl}</span><input type="text" dir="ltr" value={draft.rag.embeddingBaseUrl} onChange={(e) => setDraft((p) => ({ ...p, rag: { ...p.rag, embeddingBaseUrl: e.target.value } }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
                  <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.ragEmbeddingModel}</span><input type="text" dir="ltr" value={draft.rag.embeddingModel} onChange={(e) => setDraft((p) => ({ ...p, rag: { ...p.rag, embeddingModel: e.target.value } }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.ragTopK}</span><input type="number" min={2} max={14} value={draft.rag.topK} onChange={(e) => setDraft((p) => ({ ...p, rag: { ...p.rag, topK: Number(e.target.value) || 6 } }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
                <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.ragChunkLines}</span><input type="number" min={30} max={140} value={draft.rag.chunkLines} onChange={(e) => setDraft((p) => ({ ...p, rag: { ...p.rag, chunkLines: Number(e.target.value) || 60 } }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" /></label>
              </div>
            </div>

            {/* Graphify Card */}
            <div className="space-y-2 rounded-xl border border-navy-border bg-navy-900/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-ink-primary"><Network className="h-4 w-4 text-accent-violet" />{t.graphifySectionTitle}</span>
                <button type="button" onClick={onReloadGraphify} className="flex items-center gap-1 rounded-lg border border-navy-borderStrong bg-navy-800 px-2 py-0.5 text-[11px]"><RefreshCw className="h-3 w-3 text-accent-violet" /><span>Reload</span></button>
              </div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.graphify.enabled} onChange={(e) => setDraft((p) => ({ ...p, graphify: { ...p.graphify, enabled: e.target.checked } }))} /><span>{t.graphifyEnable}</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.graphify.autoInjectSummary} onChange={(e) => setDraft((p) => ({ ...p, graphify: { ...p.graphify, autoInjectSummary: e.target.checked } }))} /><span>{t.graphifyAutoInject}</span></label>
              <label className="block space-y-1"><span className="text-[10.5px] text-ink-muted">{t.graphifyPathLabel}</span><input type="text" dir="ltr" value={draft.graphify.graphPath} onChange={(e) => setDraft((p) => ({ ...p, graphify: { ...p.graphify, graphPath: e.target.value } }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1 font-mono text-[11.5px]" /></label>
              <div className={`rounded-lg px-2.5 py-1.5 text-[11px] ${graphifyStatus.available ? 'bg-accent-violet/15 text-accent-violet' : 'bg-navy-950/70 text-ink-muted'}`}>
                {graphifyStatus.available ? `${t.graphifyActive}: ${graphifyStatus.nodeCount} nodes · ${graphifyStatus.edgeCount} edges · ${graphifyStatus.communityCount} communities` : (graphifyStatus.error || t.graphifyNotFound)}
              </div>
            </div>
          </div>
        )}

        {tab === 'safety' && (
          <div className="space-y-3">
            <div className="space-y-2 rounded-xl border border-navy-border bg-navy-900/75 p-3">
              <div className="font-semibold text-ink-primary">{t.autoApproveTitle}</div>
              {([['readFiles', t.autoApproveRead], ['writeFiles', t.autoApproveWrite], ['safeCommands', t.autoApproveSafeCmd], ['dangerousCommands', t.autoApproveDangerCmd], ['mcpTools', t.autoApproveMcp]] as const).map(([f, lbl]) => (
                <label key={f} className="flex items-center gap-2"><input type="checkbox" checked={draft.autoApprove[f]} onChange={(e) => setDraft((p) => ({ ...p, autoApprove: { ...p.autoApprove, [f]: e.target.checked } }))} /><span>{lbl}</span></label>
              ))}
            </div>
            <label className="block space-y-1 rounded-xl border border-navy-border bg-navy-900/75 p-3">
              <span className="font-semibold text-ink-primary">{t.safeCommandPrefixes}</span>
              <textarea rows={4} dir="ltr" value={draft.autoApprove.safeCommandPrefixes.join('\n')} onChange={(e) => setDraft((p) => ({ ...p, autoApprove: { ...p.autoApprove, safeCommandPrefixes: e.target.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) } }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 p-2 font-mono text-[11.5px]" />
            </label>
            <div className="space-y-2 rounded-xl border border-navy-border bg-navy-900/75 p-3">
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.autoDiagnosticsAfterEdit} onChange={(e) => setDraft((p) => ({ ...p, autoDiagnosticsAfterEdit: e.target.checked }))} /><span>{t.autoDiagnostics}</span></label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.llmPoweredCompaction} onChange={(e) => setDraft((p) => ({ ...p, llmPoweredCompaction: e.target.checked }))} /><span>{t.llmCompactionLabel}</span></label>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.compactionThreshold} ({Math.round(draft.compactionThreshold * 100)}%)</span><input type="range" min={0.45} max={0.95} step={0.05} value={draft.compactionThreshold} onChange={(e) => setDraft((p) => ({ ...p, compactionThreshold: Number(e.target.value) }))} className="w-full" /></label>
                <label className="space-y-1"><span className="text-[10.5px] text-ink-muted">{t.maxAgentSteps}</span><input type="number" min={5} max={100} value={draft.maxAgentSteps} onChange={(e) => setDraft((p) => ({ ...p, maxAgentSteps: Number(e.target.value) || 30 }))} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono" /></label>
              </div>
            </div>
          </div>
        )}

        {tab === 'mcp' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={addMcp} className="flex items-center gap-1 rounded-lg border border-navy-borderStrong bg-navy-800 px-2.5 py-1 text-[11px]"><Plus className="h-3.5 w-3.5 text-accent-sky" /><span>{t.mcpAddServer}</span></button>
              <button type="button" onClick={onRefreshMcp} className="flex items-center gap-1 rounded-lg border border-navy-border bg-navy-900 px-2.5 py-1 text-[11px] text-ink-muted hover:text-ink-primary"><RefreshCw className="h-3.5 w-3.5" /><span>{t.mcpRefresh}</span></button>
            </div>
            {draft.mcpServers.map((srv) => {
              const st = mcpStatuses.find((s) => s.id === srv.id);
              return (
                <div key={srv.id} className="space-y-2 rounded-xl border border-navy-border bg-navy-900/75 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2"><input type="checkbox" checked={srv.enabled} onChange={(e) => updMcp(srv.id, { enabled: e.target.checked })} /><input type="text" dir="ltr" value={srv.name} onChange={(e) => updMcp(srv.id, { name: e.target.value })} className="ltr-block w-36 rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-0.5 font-mono text-[11.5px]" /></div>
                    <div className="flex items-center gap-1.5">
                      {st?.connected ? <span className="flex items-center gap-1 text-[10.5px] text-accent-emerald"><CheckCircle2 className="h-3.5 w-3.5" />{st.toolCount} {t.mcpToolsCount}</span> : <span className="flex items-center gap-1 text-[10.5px] text-ink-muted"><XCircle className="h-3.5 w-3.5" />{t.mcpDisconnected}</span>}
                      <button type="button" onClick={() => delMcp(srv.id)} className="rounded p-1 text-ink-muted hover:text-accent-rose"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <select value={srv.transport} onChange={(e) => updMcp(srv.id, { transport: e.target.value as 'stdio' | 'http' })} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 text-[11.5px]"><option value="stdio">Stdio (Local Process)</option><option value="http">Streamable HTTP</option></select>
                  {srv.transport === 'stdio' ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      <input type="text" dir="ltr" placeholder="npx" value={srv.command ?? ''} onChange={(e) => updMcp(srv.id, { command: e.target.value })} className="ltr-block rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" />
                      <input type="text" dir="ltr" placeholder="args" value={(srv.args ?? []).join(' ')} onChange={(e) => updMcp(srv.id, { args: e.target.value.split(/\s+/).filter(Boolean) })} className="ltr-block col-span-2 rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" />
                    </div>
                  ) : (
                    <input type="text" dir="ltr" placeholder="http://localhost:8080/mcp" value={srv.url ?? ''} onChange={(e) => updMcp(srv.id, { url: e.target.value })} className="ltr-block w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1 font-mono text-[11px]" />
                  )}
                  {st?.error && <div className="ltr-block text-[10.5px] text-accent-rose">{st.error}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
