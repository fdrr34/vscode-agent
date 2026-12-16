import fs from 'node:fs/promises';
import path from 'node:path';
import * as vscode from 'vscode';
import type { ISecretStore } from '../../domain/interfaces';
import type { AgentMode, ExtensionSettings, McpServerConfig, ProviderProfile, UiLanguage } from '../../shared/protocol';

const SETTINGS_STATE_KEY = 'forgeAgent.persistedSettings.v3';

export function createDefaultSettings(): ExtensionSettings {
  const defaultOllama: ProviderProfile = {
    id: 'ollama-local', name: 'Ollama Local (Qwen3 Coder)', kind: 'ollama',
    baseUrl: 'http://localhost:11434', model: 'qwen3-coder:latest',
    contextWindow: 32768, maxOutputTokens: 4096, temperature: 0.2,
    toolCallProtocol: 'auto', ollamaKeepAlive: '15m', ollamaThink: false,
  };
  const defaultOpenAiCompat: ProviderProfile = {
    id: 'openai-compat', name: 'OpenAI-Compatible API', kind: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1',
    contextWindow: 128000, maxOutputTokens: 8192, temperature: 0.2, toolCallProtocol: 'auto',
  };
  const config = vscode.workspace.getConfiguration('forgeAgent');
  const defaultLang = (config.get<string>('defaultLanguage') ?? 'fa') as UiLanguage;

  return {
    language: defaultLang === 'en' ? 'en' : 'fa',
    profiles: [defaultOllama, defaultOpenAiCompat],
    planProfileId: defaultOpenAiCompat.id,
    actProfileId: defaultOllama.id,
    autoApprove: {
      readFiles: true, writeFiles: false, safeCommands: true, dangerousCommands: false, mcpTools: false,
      safeCommandPrefixes: ['git status', 'git diff', 'git log', 'npm test', 'npm run test', 'npm run lint', 'npm run typecheck', 'npx tsc --noEmit', 'pytest', 'ls', 'dir'],
    },
    mcpServers: [],
    graphify: { enabled: true, graphPath: config.get<string>('graphifyPath') ?? 'graphify-out/graph.json', autoInjectSummary: true },
    rag: {
      enabled: true,
      autoRetrieve: true,
      embeddingMode: 'bm25-only',
      embeddingBaseUrl: 'http://localhost:11434',
      embeddingModel: 'nomic-embed-text',
      topK: 6,
      chunkLines: 60,
      chunkOverlap: 12,
    },
    compactionThreshold: config.get<number>('compactionThreshold') ?? 0.75,
    llmPoweredCompaction: true,
    maxAgentSteps: config.get<number>('maxAgentSteps') ?? 30,
    autoDiagnosticsAfterEdit: config.get<boolean>('autoDiagnosticsAfterEdit') ?? true,
  };
}

export class SettingsManager {
  private settings: ExtensionSettings;

  public constructor(private readonly globalState: vscode.Memento, private readonly secretStore: ISecretStore) {
    const saved = this.globalState.get<Partial<ExtensionSettings>>(SETTINGS_STATE_KEY);
    const defaults = createDefaultSettings();
    this.settings = {
      ...defaults,
      ...saved,
      autoApprove: { ...defaults.autoApprove, ...(saved?.autoApprove ?? {}) },
      graphify: { ...defaults.graphify, ...(saved?.graphify ?? {}) },
      rag: { ...defaults.rag, ...(saved?.rag ?? {}) },
      profiles: saved?.profiles && saved.profiles.length > 0 ? saved.profiles : defaults.profiles,
      mcpServers: saved?.mcpServers ?? defaults.mcpServers,
    };
  }

  public async getSettingsWithKeyFlags(workspaceRoot?: string): Promise<ExtensionSettings> {
    const profilesWithFlags = await Promise.all(
      this.settings.profiles.map(async (p) => ({ ...p, hasApiKey: p.kind === 'ollama' ? true : await this.secretStore.hasApiKey(p.id) })),
    );
    const workspaceMcp = workspaceRoot ? await this.loadWorkspaceMcpServers(workspaceRoot) : [];
    const mergedMcpMap = new Map<string, McpServerConfig>();
    for (const s of workspaceMcp) mergedMcpMap.set(s.id, s);
    for (const s of this.settings.mcpServers) mergedMcpMap.set(s.id, s);
    return { ...this.settings, profiles: profilesWithFlags, mcpServers: Array.from(mergedMcpMap.values()) };
  }

  public getRawSettings(): ExtensionSettings { return this.settings; }

  public getProfileByMode(mode: AgentMode): ProviderProfile {
    const targetId = mode === 'plan' ? this.settings.planProfileId : this.settings.actProfileId;
    return this.settings.profiles.find((p) => p.id === targetId) ?? this.settings.profiles[0];
  }

  public async selectActiveModel(
    mode: AgentMode,
    profileId: string,
    modelOverride?: string,
    contextWindowOverride?: number,
  ): Promise<ProviderProfile | undefined> {
    const exists = this.settings.profiles.find((p) => p.id === profileId);
    if (!exists) return undefined;

    const updatedProfiles = this.settings.profiles.map((p) => {
      if (p.id !== profileId) return p;
      return {
        ...p,
        model: modelOverride?.trim() ? modelOverride.trim() : p.model,
        contextWindow:
          typeof contextWindowOverride === 'number' && contextWindowOverride >= 4096
            ? contextWindowOverride
            : p.contextWindow,
      };
    });

    this.settings = {
      ...this.settings,
      profiles: updatedProfiles,
      planProfileId: mode === 'plan' ? profileId : this.settings.planProfileId,
      actProfileId: mode === 'act' ? profileId : this.settings.actProfileId,
    };
    await this.globalState.update(SETTINGS_STATE_KEY, this.settings);
    return this.settings.profiles.find((p) => p.id === profileId);
  }

  public async setAutoRag(enabled: boolean): Promise<void> {
    this.settings = { ...this.settings, rag: { ...this.settings.rag, autoRetrieve: enabled } };
    await this.globalState.update(SETTINGS_STATE_KEY, this.settings);
  }

  public async saveSettings(next: ExtensionSettings, apiKeys?: Record<string, string>): Promise<void> {
    this.settings = { ...next, profiles: next.profiles.map(({ hasApiKey: _ignore, ...rest }) => rest) };
    await this.globalState.update(SETTINGS_STATE_KEY, this.settings);
    if (apiKeys) {
      for (const [profileId, keyValue] of Object.entries(apiKeys)) {
        if (typeof keyValue === 'string' && keyValue.trim()) await this.secretStore.setApiKey(profileId, keyValue);
      }
    }
  }

  public async setLanguage(language: UiLanguage): Promise<void> {
    this.settings = { ...this.settings, language };
    await this.globalState.update(SETTINGS_STATE_KEY, this.settings);
  }

  public async rememberAutoApproveCategory(category: 'read' | 'write' | 'safe_command' | 'dangerous_command' | 'mcp'): Promise<void> {
    const nextApprove = { ...this.settings.autoApprove };
    if (category === 'read') nextApprove.readFiles = true;
    if (category === 'write') nextApprove.writeFiles = true;
    if (category === 'safe_command') nextApprove.safeCommands = true;
    if (category === 'dangerous_command') nextApprove.dangerousCommands = true;
    if (category === 'mcp') nextApprove.mcpTools = true;
    this.settings = { ...this.settings, autoApprove: nextApprove };
    await this.globalState.update(SETTINGS_STATE_KEY, this.settings);
  }

  private async loadWorkspaceMcpServers(workspaceRoot: string): Promise<McpServerConfig[]> {
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(workspaceRoot, '.agent', 'mcp.json'), 'utf-8')) as {
        mcpServers?: Record<string, { command?: string; args?: string[]; env?: Record<string, string>; url?: string; headers?: Record<string, string>; enabled?: boolean }>;
      };
      if (!parsed.mcpServers) return [];
      return Object.entries(parsed.mcpServers).map(([name, cfg]) => ({
        id: `ws_${name}`, name, enabled: cfg.enabled ?? true, transport: cfg.url ? 'http' : 'stdio',
        command: cfg.command, args: cfg.args, env: cfg.env, url: cfg.url, headers: cfg.headers,
      }));
    } catch { return []; }
  }
}
