import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import type { GraphifyService } from '../../infrastructure/graphify/graphifyService';
import type { RagIndexService } from '../../infrastructure/rag/ragIndexService';
import type { RulesAndSkillsManager } from '../../infrastructure/rules/rulesAndSkillsManager';
import type { IgnoreService } from '../../infrastructure/safety/ignoreService';
import { formatWorkspaceDiagnostics } from '../../infrastructure/tools/diagnosticsTool';
import type { AgentMode, GraphifyConfig, RagChunkReference, RagConfig, UiLanguage } from '../../shared/protocol';

const execFileAsync = promisify(execFile);

export class ContextBuilder {
  public constructor(
    private readonly ignoreService: IgnoreService,
    private readonly graphifyService: GraphifyService,
    private readonly ragService: RagIndexService,
    private readonly rulesAndSkills: RulesAndSkillsManager,
  ) {}

  public async buildSystemPrompt(
    workspaceRoot: string,
    mode: AgentMode,
    language: UiLanguage,
    graphifyConfig: GraphifyConfig,
    referencedPaths: string[] = [],
  ): Promise<string> {
    const projectRules = await this.loadProjectRules(workspaceRoot);
    const activeEditor = this.getActiveEditorInfo(workspaceRoot);
    const topLevelTree = await this.getTopLevelSummary(workspaceRoot);
    const contextPaths = [...referencedPaths, ...(activeEditor.relPath ? [activeEditor.relPath] : [])];
    const customRules = this.rulesAndSkills.buildRulesPromptSection(contextPaths);
    const skillsCatalog = this.rulesAndSkills.buildSkillsCatalogSection();
    const graphifySummary =
      graphifyConfig.enabled && graphifyConfig.autoInjectSummary
        ? this.graphifyService.buildSystemPromptSummary()
        : '';

    const ragStatus = this.ragService.getStatus();
    const ragSummary = ragStatus.indexed
      ? `## Codebase RAG Index Active\n${ragStatus.fileCount} files (${ragStatus.chunkCount} semantic chunks, mode: ${ragStatus.hasVectors ? 'Hybrid Vector+BM25' : 'Code-Aware BM25'}) are indexed. Use \`rag_search\` for fast semantic codebase discovery alongside \`read_file\`.`
      : '';

    const modeBlock =
      mode === 'plan'
        ? '## Current Mode: PLAN MODE (Read-Only)\n- Inspect files, query RAG (`rag_search`), Graphify (`graphify_overview`, `graphify_query`), load skills (`load_skill`), search code, and check diagnostics.\n- Do NOT modify files or run commands. Produce a clear, concrete file-by-file plan.'
        : '## Current Mode: ACT MODE (Autonomous Execution)\n- Full access to read, `apply_diff`, write, delete, `rag_search`, Graphify, skills, diagnostics, and terminal.\n- Prefer `apply_diff` over rewriting full files and check diagnostics after edits.';

    const langGuide =
      language === 'fa'
        ? 'Respond in clear Persian (فارسی) when the user writes in Persian; keep code identifiers, paths, and code fences in English/LTR.'
        : 'Respond clearly and concisely in the user language.';

    return [
      'You are Forge Code Agent, a senior software engineer inside VS Code.',
      langGuide,
      modeBlock,
      '## Live Execution Annotations\nTreat `<user_live_annotation>` blocks as highest-priority live course corrections from the user.',
      `## Workspace Root\n${workspaceRoot || '(no workspace open)'}`,
      topLevelTree ? `## Top-Level Project Structure\n${topLevelTree}` : '',
      activeEditor.summary ? `## Active Editor\n${activeEditor.summary}` : '',
      ragSummary,
      graphifySummary,
      projectRules ? `## Project Rules Files\n${projectRules}` : '',
      customRules,
      skillsCatalog,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  public async expandMentionsAndSkills(
    promptText: string,
    workspaceRoot: string,
    ragConfig: RagConfig,
  ): Promise<{ expandedPrompt: string; referencedPaths: string[]; ragReferences: RagChunkReference[] }> {
    const attachments: string[] = [];
    const referencedPaths: string[] = [];
    let ragReferences: RagChunkReference[] = [];
    const seenSkills = new Set<string>();

    for (const m of promptText.matchAll(/(?:^|\s)\/([a-zA-Z0-9\u0600-\u06FF_-]+)/g)) {
      const slug = m[1];
      if (slug.toLowerCase() === 'compact' || seenSkills.has(slug.toLowerCase())) continue;
      const sk = this.rulesAndSkills.findSkillBySlug(slug);
      if (sk) {
        seenSkills.add(slug.toLowerCase());
        attachments.push(`<invoked_skill slug="${sk.slug}" name="${sk.name}">\n${sk.instructions}\n</invoked_skill>`);
      }
    }

    if (workspaceRoot) {
      for (const m of promptText.matchAll(/@file:([^\s,;`]+)/g)) {
        const rel = m[1].replace(/\\/g, '/');
        referencedPaths.push(rel);
        if (this.ignoreService.isIgnored(rel)) { attachments.push(`[Ignored: ${rel}]`); continue; }
        try {
          const abs = path.resolve(workspaceRoot, rel);
          if (!abs.startsWith(workspaceRoot)) continue;
          const c = await fs.readFile(abs, 'utf-8');
          attachments.push(`<attached_file path="${rel}">\n${c.length > 20000 ? `${c.slice(0, 20000)}\n... [truncated]` : c}\n</attached_file>`);
        } catch { attachments.push(`[Could not read @file:${rel}]`); }
      }

      for (const m of promptText.matchAll(/@folder:([^\s,;`]+)/g)) {
        const rel = m[1].replace(/\\/g, '/');
        referencedPaths.push(rel);
        try {
          const abs = path.resolve(workspaceRoot, rel);
          if (!abs.startsWith(workspaceRoot)) continue;
          const list = (await fs.readdir(abs, { withFileTypes: true }))
            .filter((e) => !this.ignoreService.isIgnored(path.posix.join(rel, e.name)))
            .slice(0, 120)
            .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
            .join('\n');
          attachments.push(`<attached_folder path="${rel}">\n${list}\n</attached_folder>`);
        } catch { attachments.push(`[Could not read @folder:${rel}]`); }
      }

      if (/(^|\s)@problems\b/.test(promptText)) {
        attachments.push(`<workspace_problems>\n${formatWorkspaceDiagnostics(workspaceRoot) || 'No errors or warnings.'}\n</workspace_problems>`);
      }

      if (/(^|\s)@git\b/.test(promptText)) {
        try {
          const { stdout: s } = await execFileAsync('git', ['status', '--short'], { cwd: workspaceRoot });
          const { stdout: d } = await execFileAsync('git', ['diff', '--stat'], { cwd: workspaceRoot });
          attachments.push(`<git_context>\nStatus:\n${s.trim() || '(clean)'}\n\nDiff Stat:\n${d.trim() || '(none)'}\n</git_context>`);
        } catch { attachments.push('<git_context>Git unavailable.</git_context>'); }
      }

      for (const m of promptText.matchAll(/@graph:([^\s,;`]+)/g)) {
        attachments.push(`<graphify_query_context query="${m[1]}">\n${this.graphifyService.queryGraph({ query: m[1], depth: 2, maxNodes: 30 })}\n</graphify_query_context>`);
      }
      if (/(^|\s)@graph(?=\s|$)/.test(promptText)) {
        attachments.push(`<graphify_overview_context>\n${this.graphifyService.getOverview(15, 12)}\n</graphify_overview_context>`);
      }

      // Explicit @codebase / @codebase:<query> OR automatic RAG retrieval
      const explicitCodebaseQuery = promptText.match(/@codebase:([^\s,;`]+)/)?.[1];
      const hasExplicitCodebase = /(^|\s)@codebase\b/.test(promptText);
      const ragStatus = this.ragService.getStatus();

      if (ragStatus.indexed && (hasExplicitCodebase || (ragConfig.enabled && ragConfig.autoRetrieve))) {
        const ragQuery = explicitCodebaseQuery || promptText.replace(/@(?:file|folder|graph|codebase)(?::[^\s]+)?/g, '').trim();
        const hits = await this.ragService.search(ragQuery, ragConfig, hasExplicitCodebase ? Math.max(8, ragConfig.topK) : ragConfig.topK);
        if (hits.length > 0) {
          const formatted = this.ragService.formatHitsForPrompt(hits);
          attachments.push(formatted.block);
          ragReferences = formatted.references;
          for (const ref of formatted.references) referencedPaths.push(ref.filePath);
        }
      }
    }

    return {
      expandedPrompt: attachments.length ? `${promptText}\n\n---\nAttached Context:\n${attachments.join('\n\n')}` : promptText,
      referencedPaths,
      ragReferences,
    };
  }

  public async suggestMentions(workspaceRoot: string, kind: 'file' | 'folder', query: string): Promise<string[]> {
    if (!workspaceRoot) return [];
    const q = query.trim().toLowerCase();
    const out: string[] = [];
    const walk = async (dir: string, d: number): Promise<void> => {
      if (out.length >= 25 || d > 5) return;
      for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (out.length >= 25) break;
        const full = path.join(dir, e.name);
        const rel = path.relative(workspaceRoot, full).replace(/\\/g, '/');
        if (this.ignoreService.isIgnored(rel)) continue;
        if (e.isDirectory()) { if (kind === 'folder' && (!q || rel.toLowerCase().includes(q))) out.push(rel); await walk(full, d + 1); }
        else if (kind === 'file' && (!q || rel.toLowerCase().includes(q))) out.push(rel);
      }
    };
    await walk(workspaceRoot, 0);
    return out;
  }

  private async loadProjectRules(root: string): Promise<string> {
    if (!root) return '';
    const parts: string[] = [];
    for (const f of ['AGENTS.md', '.agentrules', '.cursorrules']) {
      try { const c = await fs.readFile(path.join(root, f), 'utf-8'); if (c.trim()) parts.push(`### ${f}\n${c.trim().slice(0, 8000)}`); } catch { /* ignore */ }
    }
    return parts.join('\n\n');
  }
  private getActiveEditorInfo(root: string): { summary: string; relPath?: string } {
    const ed = vscode.window.activeTextEditor;
    if (!ed || ed.document.uri.scheme !== 'file') return { summary: '' };
    const rel = root ? path.relative(root, ed.document.uri.fsPath).replace(/\\/g, '/') : ed.document.uri.fsPath;
    if (this.ignoreService.isIgnored(rel)) return { summary: '' };
    return { summary: `Currently open file: ${rel} (line ${ed.selection.active.line + 1})`, relPath: rel };
  }
  private async getTopLevelSummary(root: string): Promise<string> {
    if (!root) return '';
    try { return (await fs.readdir(root, { withFileTypes: true })).filter((e) => !this.ignoreService.isIgnored(e.name)).slice(0, 60).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join(', '); }
    catch { return ''; }
  }
}
