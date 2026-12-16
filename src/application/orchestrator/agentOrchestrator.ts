import crypto from 'node:crypto';
import path from 'node:path';
import type { ICheckpointManager, IMcpClientManager, ISessionRepository } from '../../domain/interfaces';
import type { LlmMessage, LlmToolCall } from '../../domain/models';
import type { GraphifyService } from '../../infrastructure/graphify/graphifyService';
import { extractXmlToolCalls } from '../../infrastructure/providers/fallbackToolParser';
import type { ProviderFactory } from '../../infrastructure/providers/providerFactory';
import type { RagIndexService } from '../../infrastructure/rag/ragIndexService';
import type { RulesAndSkillsManager } from '../../infrastructure/rules/rulesAndSkillsManager';
import type { IgnoreService } from '../../infrastructure/safety/ignoreService';
import type { SettingsManager } from '../../infrastructure/storage/settingsManager';
import { formatWorkspaceDiagnostics } from '../../infrastructure/tools/diagnosticsTool';
import type { ToolRegistry } from '../../infrastructure/tools/toolRegistry';
import type { AgentMode, AgentStateSnapshot, ChatMessage, CheckpointRecord, LiveAnnotation, QueuedPrompt, SessionSummary, ToolCallRecord } from '../../shared/protocol';
import type { ContextBuilder } from '../context/contextBuilder';
import { compactConversationSmart, computeTokenUsage } from '../context/tokenCompactor';
import { PermissionService } from '../safety/permissionService';

export interface OrchestratorCallbacks {
  onStateChange: (snapshot: AgentStateSnapshot) => void;
  onStreamDelta: (messageId: string, contentDelta?: string, reasoningDelta?: string) => void;
  onToast: (level: 'info' | 'warning' | 'error', message: string) => void;
}

export class AgentOrchestrator {
  private sessionId = `sess_${crypto.randomUUID().slice(0, 8)}`;
  private sessionTitle = 'جلسه جدید';
  private sessionCreatedAt = Date.now();
  private mode: AgentMode = 'act';
  private isRunning = false;
  private isCompacting = false;
  private statusText = '';
  private messages: ChatMessage[] = [];
  private queue: QueuedPrompt[] = [];
  private annotations: LiveAnnotation[] = [];
  private checkpoints: CheckpointRecord[] = [];
  private compactionCount = 0;
  private sessionsCache: SessionSummary[] = [];
  private runAbortController: AbortController | null = null;
  private stepAbortController: AbortController | null = null;
  private interruptedByAnnotation = false;
  private readonly permissionService: PermissionService;

  public constructor(
    private readonly workspaceRoot: string,
    private readonly settingsManager: SettingsManager,
    private readonly providerFactory: ProviderFactory,
    private readonly toolRegistry: ToolRegistry,
    private readonly contextBuilder: ContextBuilder,
    private readonly ignoreService: IgnoreService,
    private readonly graphifyService: GraphifyService,
    private readonly ragService: RagIndexService,
    private readonly rulesAndSkills: RulesAndSkillsManager,
    private readonly checkpointManager: ICheckpointManager,
    private readonly sessionRepo: ISessionRepository,
    private readonly mcpManager: IMcpClientManager,
    private readonly callbacks: OrchestratorCallbacks,
  ) {
    this.permissionService = new PermissionService(() => { void this.emitState(); });
  }

  public async initialize(): Promise<void> {
    const raw = this.settingsManager.getRawSettings();
    if (this.workspaceRoot) {
      await this.ignoreService.reload(this.workspaceRoot);
      await this.graphifyService.reload(this.workspaceRoot, raw.graphify);
      await this.ragService.loadPersistedIndex();
    }
    await this.rulesAndSkills.reload(this.workspaceRoot);
    this.sessionsCache = await this.sessionRepo.listSessions();
    this.sessionTitle = raw.language === 'fa' ? 'جلسه جدید' : 'New Session';
    await this.emitState();
  }

  public async selectActiveModel(profileId: string, modelOverride?: string, contextWindowOverride?: number): Promise<void> {
    const updated = await this.settingsManager.selectActiveModel(this.mode, profileId, modelOverride, contextWindowOverride);
    if (updated) {
      const lang = this.settingsManager.getRawSettings().language;
      this.callbacks.onToast(
        'info',
        lang === 'fa'
          ? `مدل فعال (${this.mode.toUpperCase()}) تغییر کرد به: ${updated.model}`
          : `Active ${this.mode.toUpperCase()} model switched to ${updated.model}`,
      );
      await this.emitState();
    }
  }

  public async toggleAutoRag(enabled: boolean): Promise<void> {
    await this.settingsManager.setAutoRag(enabled);
    await this.emitState();
  }

  public async indexCodebase(forceRebuild = false): Promise<void> {
    const settings = this.settingsManager.getRawSettings();
    const st = await this.ragService.indexWorkspace(settings.rag, forceRebuild);
    const lang = settings.language;
    if (st.error) {
      this.callbacks.onToast('warning', st.error);
    } else if (st.indexed) {
      this.callbacks.onToast(
        'info',
        lang === 'fa'
          ? `ایندکس RAG تکمیل شد: ${st.fileCount} فایل و ${st.chunkCount} قطعه کد آماده جستجو.`
          : `RAG indexed ${st.fileCount} files (${st.chunkCount} chunks).`,
      );
    }
    await this.emitState();
  }

  public async clearRagIndex(): Promise<void> {
    await this.ragService.clearIndex();
    const lang = this.settingsManager.getRawSettings().language;
    this.callbacks.onToast('info', lang === 'fa' ? 'ایندکس RAG پاک شد.' : 'RAG index cleared.');
    await this.emitState();
  }

  public async reloadGraphify(): Promise<void> {
    const s = this.settingsManager.getRawSettings();
    const st = await this.graphifyService.reload(this.workspaceRoot, s.graphify);
    this.callbacks.onToast(
      st.available ? 'info' : 'warning',
      st.available
        ? (s.language === 'fa' ? `Graphify بارگذاری شد (${st.nodeCount} نود، ${st.edgeCount} یال).` : `Graphify loaded (${st.nodeCount} nodes, ${st.edgeCount} edges).`)
        : (st.error || (s.language === 'fa' ? `فایل ${st.graphPath} پیدا نشد.` : `Not found: ${st.graphPath}`)),
    );
    await this.emitState();
  }

  public async getSnapshot(): Promise<AgentStateSnapshot> {
    const settings = await this.settingsManager.getSettingsWithKeyFlags(this.workspaceRoot);
    const activeProfile = this.settingsManager.getProfileByMode(this.mode);
    return {
      sessionId: this.sessionId, sessionTitle: this.sessionTitle, mode: this.mode, isRunning: this.isRunning, isCompacting: this.isCompacting,
      statusText: this.statusText, messages: this.messages, queue: this.queue, annotations: this.annotations, checkpoints: this.checkpoints,
      pendingApproval: this.permissionService.getPendingRequest(),
      tokenUsage: computeTokenUsage(this.buildLlmMessages(''), activeProfile?.contextWindow ?? 32768, this.compactionCount),
      settings, rules: this.rulesAndSkills.getRules(), skills: this.rulesAndSkills.getSkills(),
      graphifyStatus: this.graphifyService.getStatus(), ragStatus: this.ragService.getStatus(),
      mcpStatuses: this.mcpManager.getStatuses(), sessions: this.sessionsCache,
      workspaceName: this.workspaceRoot ? path.basename(this.workspaceRoot) : 'No Workspace',
    };
  }

  public async emitState(): Promise<void> { this.callbacks.onStateChange(await this.getSnapshot()); }
  public async setMode(mode: AgentMode): Promise<void> { this.mode = mode; await this.emitState(); }
  public async toggleMode(): Promise<void> { await this.setMode(this.mode === 'plan' ? 'act' : 'plan'); }

  public async submitPrompt(text: string): Promise<void> {
    const trimmed = text.trim(); if (!trimmed) return;
    const cm = trimmed.match(/^\/compact(?:\s+([\s\S]+))?$/i);
    if (cm && !this.isRunning) { await this.compactContextNow(cm[1]?.trim()); return; }
    if (/^\/index$/i.test(trimmed) && !this.isRunning) { await this.indexCodebase(false); return; }
    this.queue.push({ id: `q_${crypto.randomUUID().slice(0, 8)}`, text: trimmed, mode: this.mode, createdAt: Date.now() });
    await this.emitState();
    if (!this.isRunning) void this.drainQueueLoop();
  }

  public async removeQueuedPrompt(id: string): Promise<void> { this.queue = this.queue.filter((q) => q.id !== id); await this.emitState(); }
  public async moveQueuedPrompt(id: string, dir: 'up' | 'down'): Promise<void> {
    const idx = this.queue.findIndex((q) => q.id === id); const t = dir === 'up' ? idx - 1 : idx + 1;
    if (idx === -1 || t < 0 || t >= this.queue.length) return;
    const c = [...this.queue]; const [item] = c.splice(idx, 1); c.splice(t, 0, item); this.queue = c; await this.emitState();
  }
  public async clearQueue(): Promise<void> { this.queue = []; await this.emitState(); }

  public async addAnnotation(p: { text: string; priority: 'next-step' | 'interrupt'; targetMessageId?: string; targetToolCallId?: string }): Promise<void> {
    if (!p.text.trim()) return;
    this.annotations.push({ id: `ann_${crypto.randomUUID().slice(0, 8)}`, text: p.text.trim(), priority: p.priority, targetMessageId: p.targetMessageId, targetToolCallId: p.targetToolCallId, status: 'pending', createdAt: Date.now() });
    if (this.isRunning && p.priority === 'interrupt' && this.stepAbortController) {
      this.interruptedByAnnotation = true; this.stepAbortController.abort();
      const l = this.settingsManager.getRawSettings().language;
      this.callbacks.onToast('info', l === 'fa' ? 'یادداشت اصلاحی فوری اعمال شد؛ تغییر مسیر...' : 'Urgent annotation applied; redirecting...');
    }
    await this.persistSession(); await this.emitState();
  }

  public async dismissAnnotation(id: string): Promise<void> {
    const a = this.annotations.find((x) => x.id === id);
    if (a && a.status === 'pending') { a.status = 'dismissed'; await this.persistSession(); await this.emitState(); }
  }

  public async resolveApproval(p: { requestId: string; approved: boolean; rememberCategory?: boolean; feedbackNote?: string }): Promise<void> {
    const pend = this.permissionService.getPendingRequest();
    if (pend && p.approved && p.rememberCategory) await this.settingsManager.rememberAutoApproveCategory(pend.category);
    this.permissionService.resolvePending(p.requestId, p);
  }

  public async abortRun(): Promise<void> {
    this.interruptedByAnnotation = false; this.permissionService.cancelPending();
    this.stepAbortController?.abort(); this.runAbortController?.abort();
    this.isRunning = false; this.statusText = ''; await this.emitState();
  }

  public async compactContextNow(focusInstruction?: string): Promise<void> {
    const s = this.settingsManager.getRawSettings(); const lang = s.language;
    if (this.messages.length <= 2) { this.callbacks.onToast('info', lang === 'fa' ? 'تعداد پیام‌ها برای Compaction هنوز کم است.' : 'Not enough messages to compact.'); return; }
    if (this.isCompacting) return;
    this.isCompacting = true; this.statusText = lang === 'fa' ? 'در حال فشرده‌سازی کانتکست (Compaction)...' : 'Compacting context...';
    await this.emitState();
    try {
      const profile = this.settingsManager.getProfileByMode(this.mode);
      const provider = profile ? await this.providerFactory.createProvider(profile) : undefined;
      const { compacted, didCompact, meta } = await compactConversationSmart({
        messages: this.messages, provider, profile, useLlm: s.llmPoweredCompaction, language: lang, keepRecentCount: 4, focusInstruction, signal: new AbortController().signal,
      });
      if (didCompact && meta) {
        this.messages = compacted; this.compactionCount++; await this.persistSession();
        const saved = Math.max(0, meta.tokensBefore - meta.tokensAfter);
        this.callbacks.onToast('info', lang === 'fa' ? `Compaction انجام شد (${meta.compactedMessagesCount} پیام، صرفه‌جویی ~${saved} توکن).` : `Compacted ${meta.compactedMessagesCount} msgs (~${saved} tokens saved).`);
      }
    } finally { this.isCompacting = false; if (!this.isRunning) this.statusText = ''; await this.emitState(); }
  }

  public async newSession(): Promise<void> {
    await this.abortRun();
    this.sessionId = `sess_${crypto.randomUUID().slice(0, 8)}`;
    this.sessionTitle = this.settingsManager.getRawSettings().language === 'fa' ? 'جلسه جدید' : 'New Session';
    this.sessionCreatedAt = Date.now(); this.messages = []; this.queue = []; this.annotations = []; this.checkpoints = []; this.compactionCount = 0;
    await this.emitState();
  }

  public async loadSession(id: string): Promise<void> {
    await this.abortRun(); const loaded = await this.sessionRepo.loadSession(id); if (!loaded) return;
    this.sessionId = loaded.id; this.sessionTitle = loaded.title; this.sessionCreatedAt = loaded.createdAt;
    this.messages = loaded.messages; this.annotations = loaded.annotations ?? []; this.checkpoints = loaded.checkpoints ?? []; this.compactionCount = loaded.compactionCount ?? 0; this.queue = [];
    await this.emitState();
  }

  public async deleteSession(id: string): Promise<void> {
    await this.sessionRepo.deleteSession(id); this.sessionsCache = await this.sessionRepo.listSessions();
    if (this.sessionId === id) { await this.newSession(); return; }
    await this.emitState();
  }

  public async restoreCheckpoint(id: string): Promise<void> {
    const cp = this.checkpoints.find((c) => c.id === id); if (!cp) return;
    await this.abortRun(); const restored = await this.checkpointManager.restoreCheckpoint(cp);
    const l = this.settingsManager.getRawSettings().language;
    this.callbacks.onToast('info', l === 'fa' ? `نقطه بازیابی «${cp.label}» بازگردانی شد (${restored.length} فایل).` : `Restored "${cp.label}" (${restored.length} files).`);
    await this.emitState();
  }

  public getCheckpointById(id: string): CheckpointRecord | undefined { return this.checkpoints.find((c) => c.id === id); }

  private async drainQueueLoop(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true; this.runAbortController = new AbortController();
    try {
      while (this.queue.length && !this.runAbortController.signal.aborted) {
        const next = this.queue.shift()!;
        const cm = next.text.match(/^\/compact(?:\s+([\s\S]+))?$/i);
        if (cm) { await this.compactContextNow(cm[1]?.trim()); continue; }
        if (/^\/index$/i.test(next.text)) { await this.indexCodebase(false); continue; }
        if (next.mode) this.mode = next.mode;
        await this.executeTurn(next.text, this.runAbortController.signal);
      }
    } finally { this.isRunning = false; this.statusText = ''; this.runAbortController = null; this.stepAbortController = null; await this.persistSession(); await this.emitState(); }
  }

  private async executeTurn(rawPrompt: string, runSignal: AbortSignal): Promise<void> {
    const settings = this.settingsManager.getRawSettings();
    if (this.workspaceRoot) {
      await this.ignoreService.reload(this.workspaceRoot);
      await this.rulesAndSkills.reload(this.workspaceRoot);
      if (settings.graphify.enabled && !this.graphifyService.getStatus().available) await this.graphifyService.reload(this.workspaceRoot, settings.graphify);
    }
    const lang = settings.language;
    const { expandedPrompt, referencedPaths, ragReferences } = await this.contextBuilder.expandMentionsAndSkills(
      rawPrompt, this.workspaceRoot, settings.rag,
    );
    const userMsg: ChatMessage = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`, role: 'user', content: rawPrompt,
      ragReferences: ragReferences.length ? ragReferences : undefined, createdAt: Date.now(),
    };
    if (!this.messages.length) this.sessionTitle = rawPrompt.slice(0, 48).replace(/\s+/g, ' ');
    if (this.mode === 'act' && this.workspaceRoot) {
      const cp = await this.checkpointManager.createCheckpoint(rawPrompt.slice(0, 40), userMsg.id);
      if (cp) { this.checkpoints.push(cp); userMsg.checkpointId = cp.id; }
    }
    this.messages.push(userMsg); await this.emitState();

    const maxSteps = Math.max(1, settings.maxAgentSteps || 30);
    let expandedOverride = expandedPrompt;

    for (let step = 0; step < maxSteps; step++) {
      if (runSignal.aborted) break;
      const appliedIds = this.consumePendingAnnotations();
      // Dynamically re-read profile on EVERY step so in-chat model switching takes effect immediately!
      const profile = this.settingsManager.getProfileByMode(this.mode);
      if (!profile) { this.callbacks.onToast('error', lang === 'fa' ? 'هیچ پروفایل مدلی پیکربندی نشده است.' : 'No provider profile configured.'); break; }

      const sysPrompt = await this.contextBuilder.buildSystemPrompt(this.workspaceRoot, this.mode, lang, settings.graphify, referencedPaths);
      let llmMsgs = this.buildLlmMessages(sysPrompt, expandedOverride);
      const provider = await this.providerFactory.createProvider(profile);

      if (computeTokenUsage(llmMsgs, profile.contextWindow, this.compactionCount).utilization >= settings.compactionThreshold && this.messages.length > 5) {
        this.isCompacting = true; this.statusText = lang === 'fa' ? 'در حال Compaction خودکار...' : 'Auto-compacting...'; await this.emitState();
        const { compacted, didCompact } = await compactConversationSmart({ messages: this.messages, provider, profile, useLlm: settings.llmPoweredCompaction, language: lang, keepRecentCount: 5, signal: runSignal });
        this.isCompacting = false;
        if (didCompact) { this.messages = compacted; this.compactionCount++; llmMsgs = this.buildLlmMessages(sysPrompt, expandedOverride); }
      }

      const llmTools = this.toolRegistry.getToolsForMode(this.mode).map((t) => t.toLlmDefinition());
      const assistantMsg: ChatMessage = {
        id: `msg_${crypto.randomUUID().slice(0, 8)}`, role: 'assistant', content: '', reasoning: '', toolCalls: [],
        modelUsed: profile.model, appliedAnnotationIds: appliedIds.length ? appliedIds : undefined, createdAt: Date.now(),
      };
      this.messages.push(assistantMsg);
      this.statusText = lang === 'fa' ? `گام ${step + 1}: دریافت پاسخ از ${profile.model}...` : `Step ${step + 1}: Streaming from ${profile.model}...`;
      await this.emitState();

      this.stepAbortController = new AbortController();
      const link = () => this.stepAbortController?.abort();
      runSignal.addEventListener('abort', link, { once: true });

      let emittedTools: LlmToolCall[] = [];
      let interrupted = false;
      try {
        for await (const ch of provider.streamChat({ messages: llmMsgs, tools: llmTools, signal: this.stepAbortController.signal, profile })) {
          if (ch.reasoningDelta) { assistantMsg.reasoning = (assistantMsg.reasoning ?? '') + ch.reasoningDelta; this.callbacks.onStreamDelta(assistantMsg.id, undefined, ch.reasoningDelta); }
          if (ch.contentDelta) { assistantMsg.content += ch.contentDelta; this.callbacks.onStreamDelta(assistantMsg.id, ch.contentDelta, undefined); }
          if (ch.toolCalls?.length) emittedTools = ch.toolCalls;
        }
      } catch (err) {
        if (this.interruptedByAnnotation) {
          this.interruptedByAnnotation = false; interrupted = true;
          assistantMsg.content += lang === 'fa' ? '\n\n_[متوقف شد برای اعمال یادداشت اصلاحی]_' : '\n\n_[Interrupted for live annotation]_';
        } else if (runSignal.aborted || (err as Error)?.name === 'AbortError') break;
        else { const m = (err as Error).message || 'LLM error'; assistantMsg.content += `\n\n> **Error:** ${m}`; this.callbacks.onToast('error', m); await this.emitState(); break; }
      } finally { runSignal.removeEventListener('abort', link); this.stepAbortController = null; }

      if (assistantMsg.content.includes('<tool_call>')) {
        const cleaned = extractXmlToolCalls(assistantMsg.content);
        assistantMsg.content = cleaned.cleanedText;
        if (!emittedTools.length && cleaned.toolCalls.length) emittedTools = cleaned.toolCalls;
      }
      expandedOverride = '';
      if (interrupted) { await this.emitState(); continue; }
      if (!emittedTools.length) { if (this.annotations.some((a) => a.status === 'pending')) { await this.emitState(); continue; } await this.emitState(); break; }

      const mutated = new Set<string>();
      for (const tc of emittedTools) {
        if (runSignal.aborted || this.annotations.some((a) => a.status === 'pending' && a.priority === 'interrupt')) break;
        const rec: ToolCallRecord = { id: tc.id, name: tc.name, args: tc.arguments, status: 'running', startedAt: Date.now() };
        assistantMsg.toolCalls = [...(assistantMsg.toolCalls ?? []), rec];
        const tool = this.toolRegistry.resolveTool(tc.name, this.mode);
        if (!tool) { rec.status = 'failed'; rec.error = this.mode === 'plan' ? `Disabled in Plan Mode: ${tc.name}` : `Unknown tool: ${tc.name}`; rec.finishedAt = Date.now(); await this.emitState(); continue; }

        const cur = this.settingsManager.getRawSettings();
        const cat = tool.classifyApproval(tc.arguments, cur.autoApprove.safeCommandPrefixes);
        if (!this.permissionService.isAutoApproved(cat, cur.autoApprove)) {
          rec.status = 'pending_approval'; this.statusText = lang === 'fa' ? `در انتظار تایید ${tool.name}...` : `Awaiting approval: ${tool.name}...`; await this.emitState();
          const diffPreview = tool.previewDiff ? await tool.previewDiff(tc.arguments, this.workspaceRoot) : undefined;
          const dec = await this.permissionService.requestApproval({ toolCallId: rec.id, toolName: tool.name, category: cat, summary: tool.summarizeCall(tc.arguments), args: tc.arguments, diffPreview, signal: runSignal });
          if (!dec.approved) { rec.status = 'denied'; rec.error = dec.feedbackNote ? `Denied: ${dec.feedbackNote}` : 'Denied.'; rec.finishedAt = Date.now(); await this.emitState(); continue; }
        }

        rec.status = 'running'; this.statusText = lang === 'fa' ? `اجرا: ${tool.summarizeCall(tc.arguments)}` : `Running: ${tool.summarizeCall(tc.arguments)}`; await this.emitState();
        const res = await tool.execute(tc.arguments, { workspaceRoot: this.workspaceRoot, signal: runSignal, onProgress: (l) => { rec.output = l; void this.emitState(); } });
        rec.status = res.success ? 'completed' : 'failed'; rec.output = res.output; rec.error = res.error; rec.diff = res.diff; rec.finishedAt = Date.now();
        for (const f of res.mutatedFiles ?? []) mutated.add(f);
        await this.emitState();
      }

      if (mutated.size && this.settingsManager.getRawSettings().autoDiagnosticsAfterEdit && this.workspaceRoot) {
        await new Promise((r) => setTimeout(r, 350));
        const diag = formatWorkspaceDiagnostics(this.workspaceRoot, Array.from(mutated));
        const last = assistantMsg.toolCalls?.[assistantMsg.toolCalls.length - 1];
        if (diag && last) last.output = `${last.output ?? ''}\n\n[Auto Diagnostics]\n${diag}`;
      }
      await this.persistSession(); await this.emitState();
    }
  }

  private consumePendingAnnotations(): string[] {
    const pend = this.annotations.filter((a) => a.status === 'pending'); if (!pend.length) return [];
    const now = Date.now(); const ids: string[] = []; const blocks: string[] = [];
    for (const a of pend) {
      a.status = 'applied'; a.appliedAt = now; ids.push(a.id);
      const t = a.targetToolCallId ? ` target_tool_call="${a.targetToolCallId}"` : a.targetMessageId ? ` target_message="${a.targetMessageId}"` : '';
      blocks.push(`<user_live_annotation id="${a.id}" priority="${a.priority}"${t}>\n${a.text}\n</user_live_annotation>`);
    }
    this.messages.push({ id: `msg_${crypto.randomUUID().slice(0, 8)}`, role: 'system', content: ['LIVE STEERING CORRECTION:', ...blocks].join('\n'), appliedAnnotationIds: ids, createdAt: now });
    return ids;
  }

  private buildLlmMessages(sysPrompt: string, expandedLast?: string): LlmMessage[] {
    const res: LlmMessage[] = sysPrompt ? [{ role: 'system', content: sysPrompt }] : [];
    let lastU = -1; for (let i = this.messages.length - 1; i >= 0; i--) if (this.messages[i].role === 'user') { lastU = i; break; }
    for (let i = 0; i < this.messages.length; i++) {
      const m = this.messages[i];
      if (m.role === 'user') { res.push({ role: 'user', content: i === lastU && expandedLast ? expandedLast : m.content }); continue; }
      if (m.role === 'system') { res.push({ role: 'user', content: `${m.isCompactionSummary ? '[COMPACTED CONVERSATION CONTEXT]\n' : ''}${m.content}` }); continue; }
      const tcs = (m.toolCalls ?? []).map((t) => ({ id: t.id, name: t.name, arguments: t.args }));
      res.push({ role: 'assistant', content: m.content, toolCalls: tcs.length ? tcs : undefined });
      for (const tc of m.toolCalls ?? []) res.push({ role: 'tool', toolCallId: tc.id, toolName: tc.name, content: tc.status === 'completed' ? tc.output || '(ok)' : `ERROR (${tc.status}): ${tc.error ?? 'Unknown'}${tc.output ? `\n${tc.output}` : ''}` });
    }
    return res;
  }

  private async persistSession(): Promise<void> {
    if (!this.messages.length) return;
    await this.sessionRepo.saveSession({ id: this.sessionId, title: this.sessionTitle, createdAt: this.sessionCreatedAt, updatedAt: Date.now(), messages: this.messages, annotations: this.annotations, checkpoints: this.checkpoints, compactionCount: this.compactionCount });
    this.sessionsCache = await this.sessionRepo.listSessions();
  }
}
