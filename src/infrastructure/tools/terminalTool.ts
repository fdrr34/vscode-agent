import { spawn } from 'node:child_process';
import path from 'node:path';
import * as vscode from 'vscode';
import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionContext, ToolExecutionResult } from '../../domain/models';

const DANGEROUS = [/\brm\s+-rf\b/i, /\bdel\s+\/f\b/i, /\bformat\s+[a-z]:/i, /\bgit\s+push\s+--force\b/i, /\bgit\s+reset\s+--hard\b/i, /\bdrop\s+table\b/i, /\bsudo\b/i];

export class RunCommandTool implements ITool {
  public readonly name = 'run_command';
  public readonly description = 'Run a shell command in workspace root and return stdout, stderr, and exit code.';
  public readonly readOnly = false;
  public readonly parameters = { type: 'object', properties: { command: { type: 'string' }, cwd: { type: 'string' }, timeout_ms: { type: 'number' } }, required: ['command'] };
  private sharedTerminal?: vscode.Terminal;

  public classifyApproval(args: Record<string, unknown>, safePrefixes: string[]): ToolApprovalCategory {
    const cmd = String(args.command ?? '').trim();
    if (!cmd || DANGEROUS.some((p) => p.test(cmd))) return 'dangerous_command';
    if (!/[;&|><`]|\$\(/.test(cmd)) {
      const lower = cmd.toLowerCase();
      if (safePrefixes.some((p) => { const c = p.trim().toLowerCase(); return c && (lower === c || lower.startsWith(`${c} `)); })) return 'safe_command';
    }
    return 'dangerous_command';
  }
  public summarizeCall(a: Record<string, unknown>): string { return `$ ${String(a.command ?? '')}`; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }

  public async execute(args: Record<string, unknown>, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    const cmd = String(args.command ?? '').trim(); if (!cmd) return { success: false, output: '', error: 'Missing command' };
    const cwdRel = String(args.cwd ?? '').trim();
    const cwd = cwdRel ? path.resolve(ctx.workspaceRoot, cwdRel) : ctx.workspaceRoot;
    const timeoutMs = Math.min(600000, Number(args.timeout_ms) || (vscode.workspace.getConfiguration('forgeAgent').get<number>('commandTimeoutMs') ?? 120000));
    if (!cwdRel) { const integrated = await this.tryShell(cmd, cwd, timeoutMs, ctx); if (integrated) return integrated; }
    return this.runSpawn(cmd, cwd, timeoutMs, ctx);
  }

  private async tryShell(cmd: string, cwd: string, timeoutMs: number, ctx: ToolExecutionContext): Promise<ToolExecutionResult | null> {
    try {
      if (!this.sharedTerminal || this.sharedTerminal.exitStatus !== undefined) this.sharedTerminal = vscode.window.createTerminal({ name: 'Forge Code Agent', cwd });
      if (!this.sharedTerminal.shellIntegration) return null;
      this.sharedTerminal.show(true);
      const exec = this.sharedTerminal.shellIntegration.executeCommand(cmd);
      let out = '';
      const exitP = new Promise<number | undefined>((resolve) => {
        const sub = vscode.window.onDidEndTerminalShellExecution((e) => { if (e.execution === exec) { sub.dispose(); resolve(e.exitCode); } });
        const t = setTimeout(() => { sub.dispose(); resolve(undefined); }, timeoutMs);
        ctx.signal.addEventListener('abort', () => { clearTimeout(t); sub.dispose(); resolve(130); }, { once: true });
      });
      for await (const ch of exec.read()) { if (ctx.signal.aborted) break; out = (out + stripAnsi(ch)).slice(-24000); ctx.onProgress?.(out); }
      const ec = await exitP;
      return { success: ec === 0, output: `Exit code: ${ec ?? 'unknown'}\n${out.trim() || '(no output)'}`, error: ec === 0 ? undefined : `Exited with code ${ec ?? 'unknown'}` };
    } catch { return null; }
  }

  private runSpawn(cmd: string, cwd: string, timeoutMs: number, ctx: ToolExecutionContext): Promise<ToolExecutionResult> {
    return new Promise((resolve) => {
      const child = spawn(cmd, { cwd, shell: true, env: { ...process.env, FORCE_COLOR: '0' } });
      let out = ''; let done = false;
      const onData = (b: Buffer) => { out = (out + stripAnsi(b.toString('utf-8'))).slice(-28000); ctx.onProgress?.(out); };
      child.stdout.on('data', onData); child.stderr.on('data', onData);
      const fin = (r: ToolExecutionResult) => { if (done) return; done = true; clearTimeout(t); ctx.signal.removeEventListener('abort', onAb); resolve(r); };
      const onAb = () => { child.kill('SIGTERM'); fin({ success: false, output: out.trim(), error: 'Aborted by user.' }); };
      ctx.signal.addEventListener('abort', onAb, { once: true });
      const t = setTimeout(() => { child.kill('SIGTERM'); fin({ success: false, output: out.trim(), error: `Timed out after ${timeoutMs}ms.` }); }, timeoutMs);
      child.on('error', (e) => fin({ success: false, output: out.trim(), error: e.message }));
      child.on('close', (c) => { const ec = c ?? -1; fin({ success: ec === 0, output: `Exit code: ${ec}\n${out.trim() || '(no output)'}`, error: ec === 0 ? undefined : `Exited with code ${ec}` }); });
    });
  }
}

function stripAnsi(s: string): string {
  const esc = String.fromCharCode(27); const bel = String.fromCharCode(7);
  return s.replace(new RegExp(`${esc}\\[[0-?]*[ -/]*[@-~]`, 'g'), '').replace(new RegExp(`${esc}\\][^${bel}]*${bel}`, 'g'), '');
}
