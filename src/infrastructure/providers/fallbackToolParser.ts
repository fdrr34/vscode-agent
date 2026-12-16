import crypto from 'node:crypto';
import type { LlmToolCall, LlmToolDefinition } from '../../domain/models';

export class ThinkTagStreamSplitter {
  private inThink = false;
  private carry = '';

  public feed(chunk: string): { content: string; reasoning: string } {
    const input = this.carry + chunk;
    this.carry = '';
    let content = '';
    let reasoning = '';
    let i = 0;
    const openTag = '<think>';
    const closeTag = '</think>';

    while (i < input.length) {
      if (!this.inThink) {
        const openIdx = input.indexOf(openTag, i);
        if (openIdx !== -1) { content += input.slice(i, openIdx); this.inThink = true; i = openIdx + openTag.length; continue; }
        const partial = findPartialTagSuffix(input.slice(i), openTag);
        if (partial > 0) { content += input.slice(i, input.length - partial); this.carry = input.slice(input.length - partial); }
        else { content += input.slice(i); }
        break;
      } else {
        const closeIdx = input.indexOf(closeTag, i);
        if (closeIdx !== -1) { reasoning += input.slice(i, closeIdx); this.inThink = false; i = closeIdx + closeTag.length; continue; }
        const partial = findPartialTagSuffix(input.slice(i), closeTag);
        if (partial > 0) { reasoning += input.slice(i, input.length - partial); this.carry = input.slice(input.length - partial); }
        else { reasoning += input.slice(i); }
        break;
      }
    }
    return { content, reasoning };
  }

  public flush(): { content: string; reasoning: string } {
    const rem = this.carry; this.carry = '';
    if (!rem) return { content: '', reasoning: '' };
    return this.inThink ? { content: '', reasoning: rem } : { content: rem, reasoning: '' };
  }
}

function findPartialTagSuffix(text: string, tag: string): number {
  const maxCheck = Math.min(text.length, tag.length - 1);
  for (let len = maxCheck; len > 0; len--) if (text.endsWith(tag.slice(0, len))) return len;
  return 0;
}

export function buildXmlToolInstructions(tools: LlmToolDefinition[]): string {
  if (!tools.length) return '';
  const specs = tools.map((t) => `### ${t.name}\n${t.description}\n\`\`\`json\n${JSON.stringify(t.parameters, null, 2)}\n\`\`\``).join('\n\n');
  return [
    '## Tool Calling Protocol (Structured XML Fallback)',
    'Emit tool calls in this exact format:',
    '<tool_call>\n{"name": "tool_name", "arguments": { ... }}\n</tool_call>',
    specs,
  ].join('\n\n');
}

export function extractXmlToolCalls(text: string): { cleanedText: string; toolCalls: LlmToolCall[] } {
  const toolCalls: LlmToolCall[] = [];
  const cleanedText = text
    .replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi, (_m, rawJson: string) => {
      const trimmed = rawJson.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      try {
        const obj = JSON.parse(trimmed) as { name?: unknown; arguments?: unknown; params?: unknown };
        if (typeof obj.name !== 'string' || !obj.name.trim()) return _m;
        const rawArgs = obj.arguments ?? obj.params ?? {};
        const args = typeof rawArgs === 'string' ? (JSON.parse(rawArgs) as Record<string, unknown>) : (rawArgs as Record<string, unknown>) ?? {};
        toolCalls.push({ id: `xml_${crypto.randomUUID().slice(0, 8)}`, name: obj.name.trim(), arguments: args });
        return '';
      } catch { return _m; }
    })
    .trim();
  return { cleanedText, toolCalls };
}

export async function fetchWithRetry(url: string, init: RequestInit, maxRetries = 3): Promise<Response> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const res = await fetch(url, init);
      if (res.ok || (res.status < 500 && res.status !== 429 && res.status !== 408) || attempt === maxRetries) return res;
      const retrySec = Number(res.headers.get('retry-after') ?? NaN);
      await sleep(Number.isFinite(retrySec) ? Math.min(retrySec * 1000, 15000) : Math.min(1000 * Math.pow(2, attempt) + Math.random() * 300, 12000), init.signal ?? undefined);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || init.signal?.aborted) throw err;
      lastError = err;
      if (attempt === maxRetries) throw lastError;
      await sleep(Math.min(1000 * Math.pow(2, attempt) + Math.random() * 300, 10000), init.signal ?? undefined);
    }
    attempt++;
  }
  throw lastError instanceof Error ? lastError : new Error('Request failed');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
    const t = setTimeout(() => { signal?.removeEventListener('abort', onA); resolve(); }, ms);
    const onA = () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', onA, { once: true });
  });
}
