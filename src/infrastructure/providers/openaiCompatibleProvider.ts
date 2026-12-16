import crypto from 'node:crypto';
import type { ILlmProvider } from '../../domain/interfaces';
import type { LlmChatRequest, LlmMessage, LlmStreamChunk, LlmToolCall } from '../../domain/models';
import { ThinkTagStreamSplitter, buildXmlToolInstructions, extractXmlToolCalls, fetchWithRetry } from './fallbackToolParser';

interface OpenAiToolAcc { id: string; name: string; argumentsText: string; }

export class OpenAiCompatibleProvider implements ILlmProvider {
  public constructor(private readonly apiKey?: string) {}

  public async *streamChat(request: LlmChatRequest): AsyncGenerator<LlmStreamChunk, void, unknown> {
    const { profile, tools, signal } = request;
    const useXml = profile.toolCallProtocol === 'xml-fallback';
    const messages = this.mapMessages(request.messages, useXml ? tools : []);
    const clean = profile.baseUrl.trim().replace(/\/+$/, '');
    const endpoint = clean.endsWith('/chat/completions') ? clean : clean.endsWith('/v1') ? `${clean}/chat/completions` : `${clean}/v1/chat/completions`;

    const body: Record<string, unknown> = {
      model: profile.model, messages, stream: true, temperature: profile.temperature, max_tokens: profile.maxOutputTokens,
    };
    if (!useXml && tools.length > 0) {
      body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
      body.tool_choice = 'auto';
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(profile.customHeaders ?? {}) };
    if (this.apiKey?.trim()) headers.Authorization = `Bearer ${this.apiKey.trim()}`;

    const res = await fetchWithRetry(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal });
    if (!res.ok) throw new Error(`OpenAI-compatible API error (${res.status}): ${(await res.text().catch(() => '')).slice(0, 600)}`);
    if (!res.body) throw new Error('Empty streaming body.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const splitter = new ThinkTagStreamSplitter();
    const toolAccs = new Map<number, OpenAiToolAcc>();
    let buf = '';
    let contentAcc = '';
    let promptTokens: number | undefined;
    let completionTokens: number | undefined;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') break;
          let parsed: Record<string, unknown>;
          try { parsed = JSON.parse(payload) as Record<string, unknown>; } catch { continue; }
          const usage = parsed.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
          if (usage) { promptTokens = usage.prompt_tokens ?? promptTokens; completionTokens = usage.completion_tokens ?? completionTokens; }
          const delta = ((parsed.choices as Array<Record<string, unknown>> | undefined)?.[0]?.delta ?? {}) as Record<string, unknown>;
          const reasoning = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : typeof delta.reasoning === 'string' ? delta.reasoning : '';
          if (reasoning) yield { reasoningDelta: reasoning };
          if (typeof delta.content === 'string' && delta.content) {
            const sp = splitter.feed(delta.content);
            if (sp.reasoning) yield { reasoningDelta: sp.reasoning };
            if (sp.content) { contentAcc += sp.content; yield { contentDelta: sp.content }; }
          }
          for (const tc of (delta.tool_calls as Array<Record<string, unknown>> | undefined) ?? []) {
            const idx = typeof tc.index === 'number' ? tc.index : 0;
            const cur = toolAccs.get(idx) ?? { id: typeof tc.id === 'string' && tc.id ? tc.id : `call_${crypto.randomUUID().slice(0, 8)}`, name: '', argumentsText: '' };
            if (typeof tc.id === 'string' && tc.id) cur.id = tc.id;
            const fn = tc.function as { name?: string; arguments?: string } | undefined;
            if (fn?.name) cur.name += fn.name;
            if (fn?.arguments) cur.argumentsText += fn.arguments;
            toolAccs.set(idx, cur);
          }
        }
      }
    } finally { reader.releaseLock(); }

    const fl = splitter.flush();
    if (fl.reasoning) yield { reasoningDelta: fl.reasoning };
    if (fl.content) { contentAcc += fl.content; yield { contentDelta: fl.content }; }

    const toolCalls: LlmToolCall[] = [];
    for (const acc of toolAccs.values()) {
      if (!acc.name) continue;
      toolCalls.push({ id: acc.id, name: acc.name.trim(), arguments: safeParseObj(acc.argumentsText) });
    }
    if (!toolCalls.length && (useXml || profile.toolCallProtocol === 'auto') && contentAcc.includes('<tool_call>')) {
      toolCalls.push(...extractXmlToolCalls(contentAcc).toolCalls);
    }
    yield { toolCalls: toolCalls.length ? toolCalls : undefined, done: true, promptTokens, completionTokens };
  }

  private mapMessages(messages: LlmMessage[], xmlTools: LlmChatRequest['tools']): Array<Record<string, unknown>> {
    const xmlBlock = xmlTools.length ? buildXmlToolInstructions(xmlTools) : '';
    let injected = false;
    const out: Array<Record<string, unknown>> = [];
    for (const m of messages) {
      if (m.role === 'system') { out.push({ role: 'system', content: xmlBlock && !injected ? `${m.content}\n\n${xmlBlock}` : m.content }); injected = injected || Boolean(xmlBlock); }
      else if (m.role === 'tool') out.push(xmlTools.length ? { role: 'user', content: `<tool_result name="${m.toolName ?? 'tool'}">\n${m.content}\n</tool_result>` } : { role: 'tool', tool_call_id: m.toolCallId ?? 'unknown', content: m.content });
      else if (m.role === 'assistant' && m.toolCalls?.length && !xmlTools.length) out.push({ role: 'assistant', content: m.content || null, tool_calls: m.toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: JSON.stringify(tc.arguments) } })) });
      else out.push({ role: m.role, content: m.content });
    }
    if (xmlBlock && !injected) out.unshift({ role: 'system', content: xmlBlock });
    return out;
  }
}

function safeParseObj(raw: string): Record<string, unknown> {
  if (!raw?.trim()) return {};
  try { const p = JSON.parse(raw); return typeof p === 'object' && p && !Array.isArray(p) ? (p as Record<string, unknown>) : { value: p }; }
  catch { return { _raw: raw }; }
}
