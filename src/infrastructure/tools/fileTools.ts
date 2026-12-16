import fs from 'node:fs/promises';
import path from 'node:path';
import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionContext, ToolExecutionResult } from '../../domain/models';
import type { IgnoreService } from '../safety/ignoreService';
import { applySearchReplaceDiff, computeLineStats } from './fuzzyDiff';

function resolveWs(root: string, inputPath: string): { absPath: string; relPath: string } {
  const absPath = path.resolve(root, inputPath);
  const relPath = path.relative(root, absPath).replace(/\\/g, '/');
  if (relPath.startsWith('..') || path.isAbsolute(relPath)) throw new Error(`Path "${inputPath}" escapes workspace root.`);
  return { absPath, relPath };
}

abstract class BaseTool implements ITool {
  public abstract readonly name: string;
  public abstract readonly description: string;
  public abstract readonly parameters: Record<string, unknown>;
  public abstract readonly readOnly: boolean;
  public abstract classifyApproval(args: Record<string, unknown>, safePrefixes: string[]): ToolApprovalCategory;
  public abstract summarizeCall(args: Record<string, unknown>): string;
  public abstract execute(args: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolExecutionResult>;
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }
}

export class ReadFileTool extends BaseTool {
  public readonly name = 'read_file';
  public readonly description = 'Read file contents with 1-based line numbers. Supports start_line and end_line.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'number' }, end_line: { type: 'number' } }, required: ['path'] };
  public constructor(private readonly ignoreService: IgnoreService) { super(); }
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Read ${String(a.path ?? '')}`; }
  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const p = String(args.path ?? '').trim();
    if (!p) return { success: false, output: '', error: 'Missing path' };
    const { absPath, relPath } = resolveWs(ctx.workspaceRoot, p);
    if (this.ignoreService.isIgnored(relPath)) return { success: false, output: '', error: `Blocked by .agentignore: ${relPath}` };
    try {
      const lines = (await fs.readFile(absPath, 'utf-8')).split(/\r?\n/);
      const s = Math.max(1, Number(args.start_line) || 1);
      const e = Math.min(lines.length, Number(args.end_line) || Math.min(lines.length, s + 399));
      const numbered = lines.slice(s - 1, e).map((l, i) => `${s + i} | ${l}`).join('\n');
      return { success: true, output: `File: ${relPath} (lines ${s}-${e} of ${lines.length})\n${numbered}${e < lines.length ? `\n... [${lines.length - e} more lines]` : ''}` };
    } catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}

export class WriteFileTool extends BaseTool {
  public readonly name = 'write_file';
  public readonly description = 'Create or replace a file. Prefer apply_diff for targeted edits.';
  public readonly readOnly = false;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] };
  public constructor(private readonly ignoreService: IgnoreService) { super(); }
  public classifyApproval(): ToolApprovalCategory { return 'write'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Write ${String(a.path ?? '')}`; }
  public async previewDiff(args: Record<string, unknown>, root: string): Promise<ToolExecutionResult['diff']> {
    const p = String(args.path ?? '').trim(); if (!p) return undefined;
    const { absPath, relPath } = resolveWs(root, p);
    const orig = await fs.readFile(absPath, 'utf-8').catch(() => '');
    const next = String(args.content ?? '');
    return { filePath: relPath, originalContent: orig, modifiedContent: next, ...computeLineStats(orig, next) };
  }
  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const p = String(args.path ?? '').trim(); const content = String(args.content ?? '');
    if (!p) return { success: false, output: '', error: 'Missing path' };
    const { absPath, relPath } = resolveWs(ctx.workspaceRoot, p);
    if (this.ignoreService.isIgnored(relPath)) return { success: false, output: '', error: `Blocked by .agentignore: ${relPath}` };
    const orig = await fs.readFile(absPath, 'utf-8').catch(() => '');
    try {
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, content, 'utf-8');
      const st = computeLineStats(orig, content);
      return { success: true, output: `Wrote ${relPath} (+${st.addedLines}/-${st.removedLines}).`, mutatedFiles: [relPath], diff: { filePath: relPath, originalContent: orig, modifiedContent: content, ...st } };
    } catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}

export class ApplyDiffTool extends BaseTool {
  public readonly name = 'apply_diff';
  public readonly description = 'Apply SEARCH/REPLACE blocks:\n<<<<<<< SEARCH\nexisting\n=======\nreplacement\n>>>>>>> REPLACE';
  public readonly readOnly = false;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' }, diff: { type: 'string' } }, required: ['path', 'diff'] };
  public constructor(private readonly ignoreService: IgnoreService) { super(); }
  public classifyApproval(): ToolApprovalCategory { return 'write'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Patch ${String(a.path ?? '')}`; }
  public async previewDiff(args: Record<string, unknown>, root: string): Promise<ToolExecutionResult['diff']> {
    const p = String(args.path ?? '').trim(); const d = String(args.diff ?? '');
    if (!p || !d) return undefined;
    try {
      const { absPath, relPath } = resolveWs(root, p);
      const orig = await fs.readFile(absPath, 'utf-8');
      const res = applySearchReplaceDiff(orig, d);
      if (!res.success) return undefined;
      return { filePath: relPath, originalContent: orig, modifiedContent: res.content, ...computeLineStats(orig, res.content) };
    } catch { return undefined; }
  }
  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const p = String(args.path ?? '').trim(); const d = String(args.diff ?? '');
    if (!p || !d) return { success: false, output: '', error: 'Missing path or diff' };
    const { absPath, relPath } = resolveWs(ctx.workspaceRoot, p);
    if (this.ignoreService.isIgnored(relPath)) return { success: false, output: '', error: `Blocked by .agentignore: ${relPath}` };
    try {
      const orig = await fs.readFile(absPath, 'utf-8');
      const res = applySearchReplaceDiff(orig, d);
      if (!res.success) return { success: false, output: '', error: res.error ?? 'Patch failed' };
      await fs.writeFile(absPath, res.content, 'utf-8');
      const st = computeLineStats(orig, res.content);
      return { success: true, output: `Applied ${res.appliedCount} block(s) to ${relPath} (+${st.addedLines}/-${st.removedLines}).`, mutatedFiles: [relPath], diff: { filePath: relPath, originalContent: orig, modifiedContent: res.content, ...st } };
    } catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}

export class DeleteFileTool extends BaseTool {
  public readonly name = 'delete_file';
  public readonly description = 'Delete a file from the workspace.';
  public readonly readOnly = false;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] };
  public constructor(private readonly ignoreService: IgnoreService) { super(); }
  public classifyApproval(): ToolApprovalCategory { return 'write'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Delete ${String(a.path ?? '')}`; }
  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const p = String(args.path ?? '').trim();
    if (!p) return { success: false, output: '', error: 'Missing path' };
    const { absPath, relPath } = resolveWs(ctx.workspaceRoot, p);
    if (this.ignoreService.isIgnored(relPath)) return { success: false, output: '', error: `Blocked by .agentignore: ${relPath}` };
    try {
      const orig = await fs.readFile(absPath, 'utf-8').catch(() => '');
      await fs.unlink(absPath);
      return { success: true, output: `Deleted ${relPath}.`, mutatedFiles: [relPath], diff: { filePath: relPath, originalContent: orig, modifiedContent: '', ...computeLineStats(orig, '') } };
    } catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}

export class ListFilesTool extends BaseTool {
  public readonly name = 'list_files';
  public readonly description = 'List files and directories inside the workspace.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' }, recursive: { type: 'boolean' }, max_entries: { type: 'number' } } };
  public constructor(private readonly ignoreService: IgnoreService) { super(); }
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return `List ${String(a.path ?? '.')}`; }
  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const { absPath } = resolveWs(ctx.workspaceRoot, String(args.path ?? '.').trim() || '.');
    const recursive = Boolean(args.recursive);
    const maxEntries = Math.min(500, Math.max(10, Number(args.max_entries) || 200));
    const out: string[] = [];
    const walk = async (dir: string, d: number): Promise<void> => {
      if (out.length >= maxEntries || d > 6) return;
      for (const e of (await fs.readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
        if (out.length >= maxEntries) break;
        const full = path.join(dir, e.name);
        const rel = path.relative(ctx.workspaceRoot, full).replace(/\\/g, '/');
        if (this.ignoreService.isIgnored(rel)) continue;
        if (e.isDirectory()) { out.push(`${rel}/`); if (recursive) await walk(full, d + 1); } else out.push(rel);
      }
    };
    try { await walk(absPath, 0); return { success: true, output: out.length ? out.join('\n') : '(empty)' }; }
    catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}
