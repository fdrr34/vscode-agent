import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as vscode from 'vscode';
import type { ContextBuilder } from '../application/context/contextBuilder';
import type { AgentOrchestrator } from '../application/orchestrator/agentOrchestrator';
import type { ICheckpointManager, IMcpClientManager } from '../domain/interfaces';
import type { GraphifyService } from '../infrastructure/graphify/graphifyService';
import type { ProviderFactory } from '../infrastructure/providers/providerFactory';
import type { RulesAndSkillsManager } from '../infrastructure/rules/rulesAndSkillsManager';
import type { SettingsManager } from '../infrastructure/storage/settingsManager';
import type { HostToWebviewMessage, WebviewToHostMessage } from '../shared/protocol';
import type { ForgeDiffContentProvider } from './diffProvider';

export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'forgeAgent.chatView';
  private view?: vscode.WebviewView;

  public constructor(
    private readonly extensionUri: vscode.Uri, private readonly workspaceRoot: string,
    private readonly orchestrator: AgentOrchestrator, private readonly settingsManager: SettingsManager,
    private readonly providerFactory: ProviderFactory, private readonly mcpManager: IMcpClientManager,
    private readonly graphifyService: GraphifyService, private readonly rulesAndSkills: RulesAndSkillsManager,
    private readonly checkpointManager: ICheckpointManager, private readonly contextBuilder: ContextBuilder,
    private readonly diffProvider: ForgeDiffContentProvider,
  ) {}

  public resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview')] };
    webviewView.webview.html = this.getHtmlForWebview(webviewView.webview);
    webviewView.webview.onDidReceiveMessage(async (msg: WebviewToHostMessage) => { await this.handleMessage(msg); });
  }

  public postMessage(message: HostToWebviewMessage): void { if (this.view) void this.view.webview.postMessage(message); }
  public revealAndInsertPrompt(text: string): void { if (this.view) { this.view.show(true); this.postMessage({ type: 'insertPromptText', text }); } }

  private async handleMessage(msg: WebviewToHostMessage): Promise<void> {
    try {
      const lang = this.settingsManager.getRawSettings().language;
      switch (msg.type) {
        case 'ready': await this.orchestrator.emitState(); break;
        case 'sendPrompt': await this.orchestrator.submitPrompt(msg.text); break;
        case 'abortRun': await this.orchestrator.abortRun(); break;
        case 'setMode': await this.orchestrator.setMode(msg.mode); break;
        case 'setLanguage': await this.settingsManager.setLanguage(msg.language); await this.orchestrator.emitState(); break;
        case 'selectActiveModel': await this.orchestrator.selectActiveModel(msg.profileId, msg.modelOverride, msg.contextWindowOverride); break;
        case 'toggleAutoRag': await this.orchestrator.toggleAutoRag(msg.enabled); break;
        case 'indexCodebase': await this.orchestrator.indexCodebase(Boolean(msg.forceRebuild)); break;
        case 'clearRagIndex': await this.orchestrator.clearRagIndex(); break;
        case 'removeQueuedPrompt': await this.orchestrator.removeQueuedPrompt(msg.id); break;
        case 'moveQueuedPrompt': await this.orchestrator.moveQueuedPrompt(msg.id, msg.direction); break;
        case 'clearQueue': await this.orchestrator.clearQueue(); break;
        case 'addAnnotation': await this.orchestrator.addAnnotation(msg); break;
        case 'dismissAnnotation': await this.orchestrator.dismissAnnotation(msg.id); break;
        case 'resolveApproval': await this.orchestrator.resolveApproval(msg); break;
        case 'openDiff': await this.diffProvider.openDiff(msg); break;
        case 'restoreCheckpoint': await this.orchestrator.restoreCheckpoint(msg.checkpointId); break;
        case 'diffCheckpoint': {
          const cp = this.orchestrator.getCheckpointById(msg.checkpointId); if (!cp) return;
          const changed = await this.checkpointManager.getChangedFilesSince(cp);
          if (!changed.length) { this.postMessage({ type: 'toast', level: 'info', message: lang === 'fa' ? 'تغییری وجود ندارد.' : 'No changes since checkpoint.' }); return; }
          for (const f of changed.slice(0, 5)) await this.diffProvider.openDiff({ ...f, title: `Checkpoint (${cp.label}) ↔ Current: ${f.filePath}` });
          break;
        }
        case 'newSession': await this.orchestrator.newSession(); break;
        case 'loadSession': await this.orchestrator.loadSession(msg.sessionId); break;
        case 'deleteSession': await this.orchestrator.deleteSession(msg.sessionId); break;
        case 'saveSettings': {
          await this.settingsManager.saveSettings(msg.settings, msg.apiKeys);
          const refreshed = await this.settingsManager.getSettingsWithKeyFlags(this.workspaceRoot);
          await this.graphifyService.reload(this.workspaceRoot, refreshed.graphify);
          await this.mcpManager.syncServers(refreshed.mcpServers);
          await this.orchestrator.emitState();
          this.postMessage({ type: 'toast', level: 'info', message: refreshed.language === 'fa' ? 'تنظیمات ذخیره شد.' : 'Settings saved.' });
          break;
        }
        case 'discoverOllamaModels': {
          try { this.postMessage({ type: 'ollamaModelsDiscovered', baseUrl: msg.baseUrl, models: await this.providerFactory.ollamaDiscovery.discoverModels(msg.baseUrl) }); }
          catch (err) { this.postMessage({ type: 'ollamaModelsDiscovered', baseUrl: msg.baseUrl, models: [], error: (err as Error).message }); }
          break;
        }
        case 'refreshMcp': {
          const s = await this.settingsManager.getSettingsWithKeyFlags(this.workspaceRoot);
          await this.mcpManager.syncServers(s.mcpServers);
          await this.orchestrator.emitState();
          break;
        }
        case 'reloadGraphify': await this.orchestrator.reloadGraphify(); break;
        case 'saveRule': await this.rulesAndSkills.saveRule(this.workspaceRoot, msg.rule); await this.orchestrator.emitState(); this.postMessage({ type: 'toast', level: 'info', message: lang === 'fa' ? 'قانون ذخیره شد.' : 'Rule saved.' }); break;
        case 'toggleRule': await this.rulesAndSkills.toggleRule(this.workspaceRoot, msg.id, msg.enabled); await this.orchestrator.emitState(); break;
        case 'deleteRule': await this.rulesAndSkills.deleteRule(this.workspaceRoot, msg.id); await this.orchestrator.emitState(); break;
        case 'saveSkill': await this.rulesAndSkills.saveSkill(this.workspaceRoot, msg.skill); await this.orchestrator.emitState(); this.postMessage({ type: 'toast', level: 'info', message: lang === 'fa' ? 'مهارت ذخیره شد.' : 'Skill saved.' }); break;
        case 'toggleSkill': await this.rulesAndSkills.toggleSkill(this.workspaceRoot, msg.id, msg.enabled); await this.orchestrator.emitState(); break;
        case 'deleteSkill': await this.rulesAndSkills.deleteSkill(this.workspaceRoot, msg.id); await this.orchestrator.emitState(); break;
        case 'searchMentionSuggestions':
          this.postMessage({ type: 'mentionSuggestions', kind: msg.kind, items: await this.contextBuilder.suggestMentions(this.workspaceRoot, msg.kind, msg.query) });
          break;
        case 'compactContextNow': await this.orchestrator.compactContextNow(msg.focusInstruction); break;
      }
    } catch (err) { this.postMessage({ type: 'toast', level: 'error', message: (err as Error).message || 'Error' }); }
  }

  private getHtmlForWebview(webview: vscode.Webview): string {
    const idx = path.join(this.extensionUri.fsPath, 'dist', 'webview', 'index.html');
    const nonce = crypto.randomBytes(16).toString('hex');
    if (fs.existsSync(idx)) {
      let html = fs.readFileSync(idx, 'utf-8');
      const baseUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview'));
      html = html.replace(/(href|src)="\.?\/?assets\/([^"]+)"/g, `$1="${baseUri}/assets/$2"`);
      const csp = [`default-src 'none'`, `style-src ${webview.cspSource} 'unsafe-inline'`, `script-src 'nonce-${nonce}' ${webview.cspSource}`, `font-src ${webview.cspSource} data:`, `img-src ${webview.cspSource} https: data:`].join('; ');
      html = html.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
      return html.replace(/<script\b/g, `<script nonce="${nonce}"`);
    }
    return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"/></head><body style="font-family:system-ui;padding:20px;color:#e2e8f0;background:#03050A"><h3>Webview UI بیلد نشده است</h3><p>در ریشه پروژه اجرا کنید: <code>npm run install:all && npm run build</code></p></body></html>`;
  }
}
