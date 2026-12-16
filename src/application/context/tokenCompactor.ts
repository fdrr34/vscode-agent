import type { ILlmProvider } from '../../domain/interfaces';
import type { LlmMessage } from '../../domain/models';
import type { ChatMessage, CompactionMeta, ProviderProfile, TokenUsage, UiLanguage } from '../../shared/protocol';

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  let ascii = 0; let nonAscii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++; else nonAscii++;
  return Math.ceil(ascii / 3.6 + nonAscii / 1.8);
}

export function estimateChatMessagesTokens(messages: ChatMessage[]): number {
  let total = 0;
  for (const m of messages) {
    total += 8 + estimateTextTokens(m.content);
    for (const tc of m.toolCalls ?? []) {
      total += estimateTextTokens(tc.name) + estimateTextTokens(JSON.stringify(tc.args));
      if (tc.output) total += estimateTextTokens(tc.output);
      if (tc.error) total += estimateTextTokens(tc.error);
    }
  }
  return total;
}

export function computeTokenUsage(messages: LlmMessage[], contextWindow: number, compactionCount: number): TokenUsage {
  let est = 0;
  for (const m of messages) { est += 6 + estimateTextTokens(m.content); if (m.toolCalls) est += estimateTextTokens(JSON.stringify(m.toolCalls)); }
  const safeWindow = Math.max(2048, contextWindow);
  return { estimatedInputTokens: est, contextWindow: safeWindow, utilization: Math.min(1, est / safeWindow), compactionCount };
}

export function compactConversationHeuristic(
  messages: ChatMessage[], keepRecentCount = 4, focusInstruction?: string,
): { compacted: ChatMessage[]; didCompact: boolean; meta?: CompactionMeta } {
  if (messages.length <= 2) return { compacted: messages, didCompact: false };
  const keep = Math.min(keepRecentCount, Math.max(1, messages.length - 2));
  const head = messages.slice(0, messages.length - keep);
  const tail = messages.slice(messages.length - keep).map(pruneHeavyTools);
  const tokensBefore = estimateChatMessagesTokens(messages);

  const files = new Set<string>();
  const bullets: string[] = [];
  for (const m of head) {
    if (m.isCompactionSummary) { bullets.push(m.content); continue; }
    const tools = m.toolCalls?.map((t) => { if (typeof t.args.path === 'string') files.add(t.args.path); return `${t.name}(${t.status})`; });
    bullets.push(`- [${m.role.toUpperCase()}] ${m.content.replace(/\s+/g, ' ').trim().slice(0, 260)}${tools?.length ? ` | Tools: ${tools.join(', ')}` : ''}`);
  }

  const summary: ChatMessage = {
    id: `compact_${Date.now()}`, role: 'system', isCompactionSummary: true, createdAt: Date.now(),
    content: [focusInstruction ? `**Focus:** ${focusInstruction}` : '', files.size ? `**Touched Files:** ${Array.from(files).join(', ')}` : '', '**Condensed History:**', ...bullets.slice(-24)].filter(Boolean).join('\n'),
  };
  const compacted = [summary, ...tail];
  const meta: CompactionMeta = { compactedMessagesCount: head.length, tokensBefore, tokensAfter: estimateChatMessagesTokens(compacted), method: 'heuristic', focusInstruction };
  summary.compactionMeta = meta;
  return { compacted, didCompact: true, meta };
}

export async function compactConversationSmart(params: {
  messages: ChatMessage[]; provider?: ILlmProvider; profile?: ProviderProfile;
  useLlm: boolean; language: UiLanguage; keepRecentCount?: number; focusInstruction?: string; signal: AbortSignal;
}): Promise<{ compacted: ChatMessage[]; didCompact: boolean; meta?: CompactionMeta }> {
  const { messages, provider, profile, useLlm, language, focusInstruction, signal } = params;
  if (messages.length <= 2) return { compacted: messages, didCompact: false };
  const keep = Math.min(params.keepRecentCount ?? 4, Math.max(1, messages.length - 2));
  const head = messages.slice(0, messages.length - keep);
  const tail = messages.slice(messages.length - keep).map(pruneHeavyTools);
  const tokensBefore = estimateChatMessagesTokens(messages);

  if (!useLlm || !provider || !profile) return compactConversationHeuristic(messages, keep, focusInstruction);

  const transcript = head.map((m) => {
    const tn = m.toolCalls?.map((tc) => `  [Tool ${tc.name} (${tc.status}) args=${JSON.stringify(tc.args).slice(0, 200)}] -> ${(tc.output ?? tc.error ?? '').slice(0, 600)}`).join('\n');
    return `[${m.role.toUpperCase()}]: ${m.content.slice(0, 2200)}${tn ? `\n${tn}` : ''}`;
  }).join('\n\n').slice(0, 36000);

  const sysPrompt = [
    'You are performing mid-chat context compaction for a VS Code coding agent.',
    'Write a structured handoff summary: 1. Goal & Decisions, 2. Files Inspected/Modified, 3. Verification/Errors, 4. Pending Next Steps.',
    focusInstruction ? `Special Focus: "${focusInstruction}"` : '',
    language === 'fa' ? 'Write in clear Persian while keeping file paths, code symbols, and commands in English.' : 'Write concisely in English.',
  ].filter(Boolean).join('\n');

  try {
    let text = '';
    for await (const ch of provider.streamChat({
      messages: [{ role: 'system', content: sysPrompt }, { role: 'user', content: `Compact ${head.length} messages:\n\n${transcript}` }],
      tools: [], signal, profile: { ...profile, temperature: 0.1, maxOutputTokens: Math.min(2048, profile.maxOutputTokens) },
    })) { if (ch.contentDelta) text += ch.contentDelta; }

    if (text.trim().length < 40) return compactConversationHeuristic(messages, keep, focusInstruction);
    const summary: ChatMessage = { id: `compact_${Date.now()}`, role: 'system', isCompactionSummary: true, content: text.trim(), createdAt: Date.now() };
    const compacted = [summary, ...tail];
    const meta: CompactionMeta = { compactedMessagesCount: head.length, tokensBefore, tokensAfter: estimateChatMessagesTokens(compacted), method: 'llm', focusInstruction };
    summary.compactionMeta = meta;
    return { compacted, didCompact: true, meta };
  } catch {
    return compactConversationHeuristic(messages, keep, focusInstruction);
  }
}

function pruneHeavyTools(m: ChatMessage): ChatMessage {
  if (!m.toolCalls?.length) return m;
  return { ...m, toolCalls: m.toolCalls.map((tc) => ({ ...tc, output: tc.output && tc.output.length > 3500 ? `${tc.output.slice(0, 2800)}\n... [trimmed]` : tc.output })) };
}
