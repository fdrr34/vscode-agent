import path from 'node:path';
import * as vscode from 'vscode';
import { ContextBuilder } from './application/context/contextBuilder';
import { AgentOrchestrator } from './application/orchestrator/agentOrchestrator';
import { GraphifyService } from './infrastructure/graphify/graphifyService';
import { McpClientManager } from './infrastructure/mcp/mcpClientManager';
import { ProviderFactory } from './infrastructure/providers/providerFactory';
import { RagIndexService } from './infrastructure/rag/ragIndexService';
import { RulesAndSkillsManager } from './infrastructure/rules/rulesAndSkillsManager';
import { IgnoreService } from './infrastructure/safety/ignoreService';
import { ShadowCheckpointManager } from './infrastructure/safety/shadowCheckpointManager';
import { VsCodeSecretStore } from './infrastructure/storage/secretStore';
import { FileSessionRepository } from './infrastructure/storage/sessionRepository';
import { SettingsManager } from './infrastructure/storage/settingsManager';
import { GetDiagnosticsTool } from './infrastructure/tools/diagnosticsTool';
import { ApplyDiffTool, DeleteFileTool, ListFilesTool, ReadFileTool, WriteFileTool } from './infrastructure/tools/fileTools';
import { GraphifyOverviewTool, GraphifyQueryTool } from './infrastructure/tools/graphifyTools';
import { RagSearchTool } from './infrastructure/tools/ragTools';
import { GetCodeOutlineTool, SearchFilesTool } from './infrastructure/tools/searchTools';
import { LoadSkillTool } from './infrastructure/tools/skillTools';
import { RunCommandTool } from './infrastructure/tools/terminalTool';
import { ToolRegistry } from './infrastructure/tools/toolRegistry';
import { ChatViewProvider } from './presentation/chatViewProvider';
import { FORGE_DIFF_SCHEME, ForgeDiffContentProvider } from './presentation/diffProvider';

let mcpClientManager: McpClientManager | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
  const globalStoragePath = context.globalStorageUri.fsPath;

  const secretStore = new VsCodeSecretStore(context.secrets);
  const settingsManager = new SettingsManager(context.globalState, secretStore);
  const providerFactory = new ProviderFactory(secretStore);
  const ignoreService = new IgnoreService();
  const graphifyService = new GraphifyService();
  const rulesAndSkills = new RulesAndSkillsManager(context.globalState);
  const checkpointManager = new ShadowCheckpointManager(workspaceRoot, globalStoragePath);
  const sessionRepo = new FileSessionRepository(globalStoragePath);
  const mcpManager = new McpClientManager();
  mcpClientManager = mcpManager;

  let orchestrator!: AgentOrchestrator;
  const ragService = new RagIndexService(
    workspaceRoot,
    globalStoragePath,
    ignoreService,
    secretStore,
    () => { void orchestrator?.emitState(); },
  );

  const toolRegistry = new ToolRegistry(
    [
      new ReadFileTool(ignoreService), new WriteFileTool(ignoreService), new ApplyDiffTool(ignoreService),
      new DeleteFileTool(ignoreService), new ListFilesTool(ignoreService), new SearchFilesTool(ignoreService),
      new GetCodeOutlineTool(ignoreService), new GetDiagnosticsTool(),
      new RagSearchTool(ragService, settingsManager),
      new GraphifyOverviewTool(graphifyService), new GraphifyQueryTool(graphifyService),
      new LoadSkillTool(rulesAndSkills), new RunCommandTool(),
    ],
    mcpManager,
  );

  const contextBuilder = new ContextBuilder(ignoreService, graphifyService, ragService, rulesAndSkills);
  const diffProvider = new ForgeDiffContentProvider();
  let chatProvider!: ChatViewProvider;

  orchestrator = new AgentOrchestrator(
    workspaceRoot, settingsManager, providerFactory, toolRegistry, contextBuilder, ignoreService,
    graphifyService, ragService, rulesAndSkills, checkpointManager, sessionRepo, mcpManager,
    {
      onStateChange: (state) => chatProvider?.postMessage({ type: 'stateSync', state }),
      onStreamDelta: (messageId, contentDelta, reasoningDelta) =>
        chatProvider?.postMessage({ type: 'streamDelta', messageId, contentDelta, reasoningDelta }),
      onToast: (level, message) => chatProvider?.postMessage({ type: 'toast', level, message }),
    },
  );

  chatProvider = new ChatViewProvider(
    context.extensionUri, workspaceRoot, orchestrator, settingsManager, providerFactory,
    mcpManager, graphifyService, rulesAndSkills, checkpointManager, contextBuilder, diffProvider,
  );

  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(FORGE_DIFF_SCHEME, diffProvider),
    diffProvider,
    vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, chatProvider, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('forgeAgent.openChat', async () => { await vscode.commands.executeCommand('forgeAgent.chatView.focus'); }),
    vscode.commands.registerCommand('forgeAgent.newSession', async () => { await orchestrator.newSession(); await vscode.commands.executeCommand('forgeAgent.chatView.focus'); }),
    vscode.commands.registerCommand('forgeAgent.toggleMode', async () => { await orchestrator.toggleMode(); }),
    vscode.commands.registerCommand('forgeAgent.compactContext', async () => { await orchestrator.compactContextNow(); }),
    vscode.commands.registerCommand('forgeAgent.indexCodebase', async () => {
      await vscode.commands.executeCommand('forgeAgent.chatView.focus');
      await orchestrator.indexCodebase(false);
    }),
    vscode.commands.registerCommand('forgeAgent.sendSelection', async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed || ed.selection.isEmpty) return;
      const sel = ed.document.getText(ed.selection);
      const rel = workspaceRoot ? path.relative(workspaceRoot, ed.document.uri.fsPath).replace(/\\/g, '/') : ed.document.fileName;
      await vscode.commands.executeCommand('forgeAgent.chatView.focus');
      chatProvider.revealAndInsertPrompt(`@file:${rel} (L${ed.selection.start.line + 1}-L${ed.selection.end.line + 1})\n\`\`\`${ed.document.languageId}\n${sel}\n\`\`\`\n`);
    }),
  );

  await orchestrator.initialize();
  const full = await settingsManager.getSettingsWithKeyFlags(workspaceRoot);
  if (full.mcpServers.some((s) => s.enabled)) {
    void mcpManager.syncServers(full.mcpServers).then(() => orchestrator.emitState());
  }
}

export async function deactivate(): Promise<void> {
  if (mcpClientManager) await mcpClientManager.dispose();
}
