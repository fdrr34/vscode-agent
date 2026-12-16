import crypto from 'node:crypto';
import type { ILlmProvider, IOllamaDiscoveryService } from '../../domain/interfaces';
import type { LlmChatRequest, LlmMessage, LlmStreamChunk, LlmToolCall } from '../../domain/models';
import type { OllamaModelSummary } from '../../shared/protocol';
import { ThinkTagStreamSplitter, buildXmlToolInstructions, extractXmlToolCalls, fetchWithRetry } from './fallbackToolParser';

export class OllamaProvider implements ILlmProvider, IOllamaDiscoveryService {
  public async *streamChat(request: LlmChatRequest): AsyncGenerator<LlmStreamChunk, void, unknown> {
    const { profile, tools, signal } = request;
    const baseUrl = normalizeUrl(profile.baseUrl);
    const useXml = profile.toolCallProtocol === 'xml-fallback';
    const payload: Record<string, unknown> = {
      model: profile.model,
      messages: this.mapMessages(request.messages, useXml ? tools : []),
      stream: true,
      keep_alive: profile.ollamaKeepAlive ?? '10m',
      options: { num_ctx: profile.contextWindow, num_predict: profile.maxOutputTokens, temperature: profile.temperature },
    };
    if (typeof profile.ollamaThink === 'boolean') payload.think = profile.ollamaThink;
    if (!useXml && tools.length) payload.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));

    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(profile.customHeaders ?? {}) };
    let res = await fetchWithRetry(`${baseUrl}/api/chat`, { method: 'POST', headers, body: JSON.stringify(payload), signal });
    if (!res.ok && res.status === 400 && profile.toolCallProtocol === 'auto' && !useXml && tools.length) {
      const errText = await res.text().catch(() => '');
      if (errText.toLowerCase().includes('tool')) {
        const fb = { ...payload, messages: this.mapMessages(request.messages, tools) };
        delete fb.tools;
        res = await fetchWithRetry(`${baseUrl}/api/chat`, { method: 'POST', headers, body: JSON.stringify(fb), signal });
      } else { throw new Error(`Ollama API error (400): ${errText.slice(0, 600)}`); }
    }
    if (!res.ok) throw new Error(`Ollama API error (${res.status}): ${(await res.text().catch(() => '')).slice(0, 600)}`);
    if (!res.body) throw new Error('Empty Ollama stream.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const splitter = new ThinkTagStreamSplitter();
    const toolCalls: LlmToolCall[] = [];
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
          if (!line) continue;
          let parsed: Record<string, unknown>;
          try { parsed = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
          if (typeof parsed.error === 'string') throw new Error(`Ollama stream error: ${parsed.error}`);
          const msg = parsed.message as Record<string, unknown> | undefined;
          if (msg) {
            if (typeof msg.thinking === 'string' && msg.thinking) yield { reasoningDelta: msg.thinking };
            if (typeof msg.content === 'string' && msg.content) {
              const sp = splitter.feed(msg.content);
              if (sp.reasoning) yield { reasoningDelta: sp.reasoning };
              if (sp.content) { contentAcc += sp.content; yield { contentDelta: sp.content }; }
            }
            for (const tc of (msg.tool_calls as Array<Record<string, unknown>> | undefined) ?? []) {
              const fn = tc.function as { name?: string; arguments?: unknown } | undefined;
              if (!fn?.name) continue;
              const args = typeof fn.arguments === 'string' ? safeParse(fn.arguments) : (fn.arguments as Record<string, unknown>) ?? {};
              toolCalls.push({ id: `ollama_${crypto.randomUUID().slice(0, 8)}`, name: fn.name.trim(), arguments: args });
            }
          }
          if (parsed.done === true) {
            if (typeof parsed.prompt_eval_count === 'number') promptTokens = parsed.prompt_eval_count;
            if (typeof parsed.eval_count === 'number') completionTokens = parsed.eval_count;
          }
        }
      }
    } finally { reader.releaseLock(); }

    const fl = splitter.flush();
    if (fl.reasoning) yield { reasoningDelta: fl.reasoning };
    if (fl.content) { contentAcc += fl.content; yield { contentDelta: fl.content }; }
    if (!toolCalls.length && contentAcc.includes('<tool_call>')) toolCalls.push(...extractXmlToolCalls(contentAcc).toolCalls);
    yield { toolCalls: toolCalls.length ? toolCalls : undefined, done: true, promptTokens, completionTokens };
  }

  public async discoverModels(baseUrl: string, signal?: AbortSignal): Promise<OllamaModelSummary[]> {
    const clean = normalizeUrl(baseUrl);
    const tagsRes = await fetch(`${clean}/api/tags`, { signal });
    if (!tagsRes.ok) throw new Error(`Could not connect to Ollama at ${clean} (HTTP ${tagsRes.status}).`);
    const tagsData = (await tagsRes.json()) as { models?: Array<{ name: string; size?: number; details?: { family?: string; parameter_size?: string } }> };
    return Promise.all(
      (tagsData.models ?? []).map(async (m): Promise<OllamaModelSummary> => {
        let contextWindow: number | undefined;
        try {
          const showRes = await fetch(`${clean}/api/show`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: m.name }), signal });
          if (showRes.ok) {
            const info = ((await showRes.json()) as { model_info?: Record<string, unknown> }).model_info ?? {};
            for (const [k, v] of Object.entries(info)) if (k.endsWith('.context_length') && typeof v === 'number') { contextWindow = v; break; }
          }
        } catch { /* ignore */ }
        return { name: m.name, sizeBytes: m.size, contextWindow, family: m.details?.family, parameterSize: m.details?.parameter_size };
      }),
    );
  }

  private mapMessages(messages: LlmMessage[], xmlTools: LlmChatRequest['tools']): Array<Record<string, unknown>> {
    const xmlBlock = xmlTools.length ? buildXmlToolInstructions(xmlTools) : '';
    let injected = false;
    const out: Array<Record<string, unknown>> = [];
    for (const m of messages) {
      if (m.role === 'system') { out.push({ role: 'system', content: xmlBlock && !injected ? `${m.content}\n\n${xmlBlock}` : m.content }); injected = injected || Boolean(xmlBlock); }
      else if (m.role === 'tool') out.push(xmlTools.length ? { role: 'user', content: `<tool_result name="${m.toolName ?? 'tool'}">\n${m.content}\n</tool_result>` } : { role: 'tool', content: m.content });
      else if (m.role === 'assistant' && m.toolCalls?.length && !xmlTools.length) out.push({ role: 'assistant', content: m.content, tool_calls: m.toolCalls.map((tc) => ({ function: { name: tc.name, arguments: tc.arguments } })) });
      else out.push({ role: m.role, content: m.content });
    }
    if (xmlBlock && !injected) out.unshift({ role: 'system', content: xmlBlock });
    return out;
  }
}

function normalizeUrl(u: string): string { return (u.trim() || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/v1$/, ''); }
function safeParse(r: string): Record<string, unknown> { try { const p = JSON.parse(r); return typeof p === 'object' && p ? (p as Record<string, unknown>) : { value: p }; } catch { return { _raw: r }; } }
