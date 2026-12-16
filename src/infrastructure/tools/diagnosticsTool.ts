import path from 'node:path';
import * as vscode from 'vscode';
import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionContext, ToolExecutionResult } from '../../domain/models';

export function formatWorkspaceDiagnostics(workspaceRoot: string, filterRelPaths?: string[]): string {
  const filterSet = filterRelPaths ? new Set(filterRelPaths.map((p) => p.replace(/\\/g, '/'))) : null;
  const lines: string[] = [];
  for (const [uri, diags] of vscode.languages.getDiagnostics()) {
    if (uri.scheme !== 'file' || !diags.length) continue;
    const rel = path.relative(workspaceRoot, uri.fsPath).replace(/\\/g, '/');
    if (rel.startsWith('..') || (filterSet && !filterSet.has(rel))) continue;
    for (const d of diags) {
      if (d.severity !== vscode.DiagnosticSeverity.Error && d.severity !== vscode.DiagnosticSeverity.Warning) continue;
      lines.push(`${d.severity === vscode.DiagnosticSeverity.Error ? 'ERROR' : 'WARNING'} ${rel}:${d.range.start.line + 1}:${d.range.start.character + 1} ${d.source ? `[${d.source}] ` : ''}${d.message}`);
    }
  }
  return lines.join('\n');
}

export class GetDiagnosticsTool implements ITool {
  public readonly name = 'get_diagnostics';
  public readonly description = 'Read compiler/linter errors and warnings from VS Code Problems panel.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { path: { type: 'string' } } };
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return a.path ? `Diagnostics (${String(a.path)})` : 'Workspace Diagnostics'; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }
  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const out = formatWorkspaceDiagnostics(ctx.workspaceRoot, args.path ? [String(args.path).trim()] : undefined);
    return { success: true, output: out || 'No errors or warnings.' };
  }
}
