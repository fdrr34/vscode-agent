import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Translations } from '../i18n/translations';

interface ParsedBlock { type: 'code' | 'heading' | 'list' | 'quote' | 'paragraph'; lang?: string; level?: number; items?: string[]; text: string; }

function parseBlocks(markdown: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const codeRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0; let match: RegExpExecArray | null;
  const pushProse = (seg: string) => {
    const lines = seg.split(/\r?\n/); let i = 0;
    while (i < lines.length) {
      const l = lines[i]; if (!l.trim()) { i++; continue; }
      const hm = l.match(/^(#{1,4})\s+(.+)$/);
      if (hm) { blocks.push({ type: 'heading', level: hm[1].length, text: hm[2] }); i++; continue; }
      if (l.trim().startsWith('>')) { const q: string[] = []; while (i < lines.length && lines[i].trim().startsWith('>')) { q.push(lines[i].trim().replace(/^>\s?/, '')); i++; } blocks.push({ type: 'quote', text: q.join('\n') }); continue; }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) { const it: string[] = []; while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { it.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')); i++; } blocks.push({ type: 'list', items: it, text: '' }); continue; }
      const p: string[] = []; while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,4})\s+/.test(lines[i]) && !lines[i].trim().startsWith('>') && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) { p.push(lines[i]); i++; }
      blocks.push({ type: 'paragraph', text: p.join('\n') });
    }
  };
  while ((match = codeRegex.exec(markdown)) !== null) {
    if (match.index > lastIndex) pushProse(markdown.slice(lastIndex, match.index));
    blocks.push({ type: 'code', lang: match[1] || 'text', text: match[2].replace(/\n$/, '') });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < markdown.length) pushProse(markdown.slice(lastIndex));
  return blocks;
}

function renderInline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const pat = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g;
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = pat.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('`')) out.push(<code key={k++} dir="ltr" className="inline-block rounded bg-navy-950/80 px-1.5 py-0.5 font-mono text-[11.5px] text-accent-sky ring-1 ring-navy-border">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith('**')) out.push(<strong key={k++} className="font-semibold text-ink-primary">{tok.slice(2, -2)}</strong>);
    else out.push(<em key={k++} className="italic text-ink-secondary">{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const CodeBlock: React.FC<{ lang: string; code: string; t: Translations }> = ({ lang, code, t }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ltr-block my-2 overflow-hidden rounded-lg border border-navy-border bg-navy-950/90">
      <div className="flex items-center justify-between border-b border-navy-border bg-navy-900/70 px-3 py-1 text-[10.5px] text-ink-muted">
        <span className="font-mono uppercase tracking-wider">{lang}</span>
        <button
          type="button"
          onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {} }}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 transition-colors hover:bg-navy-800 hover:text-ink-primary"
        >
          {copied ? <Check className="h-3 w-3 text-accent-emerald" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? t.copied : t.copyCode}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-ink-primary/95"><code>{code}</code></pre>
    </div>
  );
};

export const MarkdownRenderer: React.FC<{ content: string; t: Translations }> = ({ content, t }) => (
  <div className="space-y-2 break-words text-ink-primary/95">
    {parseBlocks(content).map((b, i) => {
      if (b.type === 'code') return <CodeBlock key={i} lang={b.lang ?? 'text'} code={b.text} t={t} />;
      if (b.type === 'heading') return <div key={i} dir="auto" className={`${b.level === 1 ? 'text-[15px] font-bold' : b.level === 2 ? 'text-[14px] font-bold' : 'text-[13px] font-semibold'} bidi-prose pt-1 text-ink-primary`}>{renderInline(b.text)}</div>;
      if (b.type === 'quote') return <blockquote key={i} dir="auto" className="bidi-prose rounded-e-lg border-s-2 border-accent-sky/70 bg-navy-850/60 ps-3 pe-2 py-1.5 text-ink-secondary">{renderInline(b.text)}</blockquote>;
      if (b.type === 'list' && b.items) return <ul key={i} className="list-disc space-y-1 ps-5 text-ink-primary/90">{b.items.map((it, li) => <li key={li} dir="auto" className="bidi-prose">{renderInline(it)}</li>)}</ul>;
      return <p key={i} dir="auto" className="bidi-prose whitespace-pre-wrap">{renderInline(b.text)}</p>;
    })}
  </div>
);
