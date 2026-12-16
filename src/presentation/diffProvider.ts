import crypto from 'node:crypto';
import * as vscode from 'vscode';
export const FORGE_DIFF_SCHEME = 'forge-diff';

export class ForgeDiffContentProvider implements vscode.TextDocumentContentProvider {
  private readonly store = new Map<string, string>();
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  public readonly onDidChange = this.emitter.event;
  public provideTextDocumentContent(uri: vscode.Uri): string { return this.store.get(uri.toString()) ?? ''; }
  public async openDiff(p: { filePath: string; originalContent: string; modifiedContent: string; title?: string }): Promise<void> {
    const id = crypto.randomUUID().slice(0, 8);
    const sp = p.filePath.replace(/^\/+/, '');
    const l = vscode.Uri.parse(`${FORGE_DIFF_SCHEME}:/before/${id}/${sp}`);
    const r = vscode.Uri.parse(`${FORGE_DIFF_SCHEME}:/after/${id}/${sp}`);
    this.store.set(l.toString(), p.originalContent); this.store.set(r.toString(), p.modifiedContent);
    await vscode.commands.executeCommand('vscode.diff', l, r, p.title ?? `Forge Diff: ${sp}`, { preview: true });
    if (this.store.size > 80) for (const k of Array.from(this.store.keys()).slice(0, 20)) this.store.delete(k);
  }
  public dispose(): void { this.store.clear(); this.emitter.dispose(); }
}
