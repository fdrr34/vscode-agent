import fs from 'node:fs/promises';
import path from 'node:path';
import * as vscode from 'vscode';
import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionContext, ToolExecutionResult } from '../../domain/models';
import type { IgnoreService } from '../safety/ignoreService';

export class SearchFilesTool implements ITool {
  public readonly name = 'search_files';
  public readonly description = 'Search workspace files using regex or text query.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { query: { type: 'string' }, path: { type: 'string' }, file_glob: { type: 'string' }, case_sensitive: { type: 'boolean' }, max_results: { type: 'number' } }, required: ['query'] };
  public constructor(private readonly ignoreService: IgnoreService) {}
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Search "${String(a.query ?? '')}"`; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }

  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const query = String(args.query ?? '').trim();
    if (!query) return { success: false, output: '', error: 'Missing query' };
    const suffix = args.file_glob ? String(args.file_glob).trim().replace(/^\*/, '') : '';
    const maxR = Math.min(200, Math.max(10, Number(args.max_results) || 80));
    const flags = Boolean(args.case_sensitive) ? 'g' : 'gi';
    let re: RegExp;
    try { re = new RegExp(query, flags); } catch { re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags); }
    const hits: string[] = [];
    const scan = async (dir: string): Promise<void> => {
      if (hits.length >= maxR || ctx.signal.aborted) return;
      for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (hits.length >= maxR || ctx.signal.aborted) break;
        const full = path.join(dir, e.name);
        const rel = path.relative(ctx.workspaceRoot, full).replace(/\\/g, '/');
        if (this.ignoreService.isIgnored(rel)) continue;
        if (e.isDirectory()) { await scan(full); continue; }
        if (suffix && !e.name.endsWith(suffix)) continue;
        const st = await fs.stat(full).catch(() => null);
        if (!st || st.size > 1024 * 1024) continue;
        const raw = await fs.readFile(full, 'utf-8').catch(() => null);
        if (!raw || raw.includes('\u0000')) continue;
        const lines = raw.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          re.lastIndex = 0;
          if (re.test(lines[i])) { hits.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 240)}`); if (hits.length >= maxR) break; }
        }
      }
    };
    await scan(path.resolve(ctx.workspaceRoot, String(args.path ?? '.').trim() || '.'));
    return { success: true, output: hits.length ? hits.join('\n') : `No matches for "${query}".` };
  }
}

export class GetCodeOutlineTool implements ITool {
  public readonly name = 'get_code_outline';
  public readonly description = 'Extract structural code outline via VS Code Language Server symbols.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] };
  public constructor(private readonly ignoreService: IgnoreService) {}
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Outline ${String(a.path ?? '')}`; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }

  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const p = String(args.path ?? '').trim(); if (!p) return { success: false, output: '', error: 'Missing path' };
    const abs = path.resolve(ctx.workspaceRoot, p);
    const rel = path.relative(ctx.workspaceRoot, abs).replace(/\\/g, '/');
    if (this.ignoreService.isIgnored(rel)) return { success: false, output: '', error: `Blocked: ${rel}` };
    try {
      const syms = await vscode.commands.executeCommand<Array<vscode.DocumentSymbol | vscode.SymbolInformation>>('vscode.executeDocumentSymbolProvider', vscode.Uri.file(abs));
      if (!syms?.length) return { success: true, output: `No symbols for ${rel}.` };
      const out: string[] = [`Outline for ${rel}:`];
      const walk = (s: vscode.DocumentSymbol, d: number) => {
        out.push(`${'  '.repeat(d)}- [${vscode.SymbolKind[s.kind] ?? 'Symbol'}] ${s.name} (L${s.range.start.line + 1})`);
        for (const c of s.children ?? []) walk(c, d + 1);
      };
      for (const s of syms) if ('children' in s) walk(s, 0); else out.push(`- [${vscode.SymbolKind[s.kind] ?? 'Symbol'}] ${s.name} (L${s.location.range.start.line + 1})`);
      return { success: true, output: out.join('\n') };
    } catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}
