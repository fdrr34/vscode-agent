export type AgentMode = 'plan' | 'act';
export type UiLanguage = 'fa' | 'en';
export type ProviderKind = 'openai-compatible' | 'ollama';
export type ToolCallProtocol = 'auto' | 'native' | 'xml-fallback';
export type ConfigScope = 'workspace' | 'global';
export type RagEmbeddingMode = 'bm25-only' | 'ollama' | 'openai-compatible';

export interface ProviderProfile {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  hasApiKey?: boolean;
  contextWindow: number;
  maxOutputTokens: number;
  temperature: number;
  toolCallProtocol: ToolCallProtocol;
  customHeaders?: Record<string, string>;
  ollamaKeepAlive?: string;
  ollamaThink?: boolean;
}

export interface AutoApproveConfig {
  readFiles: boolean;
  writeFiles: boolean;
  safeCommands: boolean;
  dangerousCommands: boolean;
  mcpTools: boolean;
  safeCommandPrefixes: string[];
}

export interface McpServerConfig {
  id: string;
  name: string;
  enabled: boolean;
  transport: 'stdio' | 'http';
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
}

export interface McpToolInfo {
  serverId: string;
  serverName: string;
  name: string;
  qualifiedName: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerStatus {
  id: string;
  name: string;
  enabled: boolean;
  connected: boolean;
  toolCount: number;
  error?: string;
}

export interface AgentRule {
  id: string;
  name: string;
  description: string;
  content: string;
  enabled: boolean;
  scope: ConfigScope;
  globs: string[];
  filePath?: string;
}

export interface AgentSkill {
  id: string;
  slug: string;
  name: string;
  description: string;
  instructions: string;
  triggers: string[];
  enabled: boolean;
  scope: ConfigScope;
  filePath?: string;
}

export interface GraphifyConfig {
  enabled: boolean;
  graphPath: string;
  autoInjectSummary: boolean;
}

export interface GraphifyStatus {
  available: boolean;
  graphPath: string;
  hasReport: boolean;
  nodeCount: number;
  edgeCount: number;
  communityCount: number;
  topHubs: Array<{ id: string; label: string; degree: number; file?: string }>;
  lastLoadedAt?: number;
  error?: string;
}

export interface RagConfig {
  enabled: boolean;
  autoRetrieve: boolean;
  embeddingMode: RagEmbeddingMode;
  embeddingBaseUrl: string;
  embeddingModel: string;
  embeddingProfileId?: string;
  topK: number;
  chunkLines: number;
  chunkOverlap: number;
}

export interface RagIndexStatus {
  indexed: boolean;
  indexing: boolean;
  progressPercent: number;
  currentFile?: string;
  fileCount: number;
  chunkCount: number;
  hasVectors: boolean;
  embeddingMode: RagEmbeddingMode;
  embeddingModel?: string;
  lastIndexedAt?: number;
  error?: string;
}

export interface RagChunkReference {
  filePath: string;
  startLine: number;
  endLine: number;
  symbol?: string;
  score: number;
}

export interface ExtensionSettings {
  language: UiLanguage;
  profiles: ProviderProfile[];
  planProfileId: string;
  actProfileId: string;
  autoApprove: AutoApproveConfig;
  mcpServers: McpServerConfig[];
  graphify: GraphifyConfig;
  rag: RagConfig;
  compactionThreshold: number;
  llmPoweredCompaction: boolean;
  maxAgentSteps: number;
  autoDiagnosticsAfterEdit: boolean;
}

export type ToolCallStatus = 'pending_approval' | 'running' | 'completed' | 'failed' | 'denied';

export interface FileDiffSummary {
  filePath: string;
  originalContent: string;
  modifiedContent: string;
  addedLines: number;
  removedLines: number;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: ToolCallStatus;
  output?: string;
  error?: string;
  diff?: FileDiffSummary;
  startedAt: number;
  finishedAt?: number;
}

export interface LiveAnnotation {
  id: string;
  text: string;
  priority: 'next-step' | 'interrupt';
  targetMessageId?: string;
  targetToolCallId?: string;
  status: 'pending' | 'applied' | 'dismissed';
  createdAt: number;
  appliedAt?: number;
}

export interface QueuedPrompt {
  id: string;
  text: string;
  mode?: AgentMode;
  createdAt: number;
}

export interface CheckpointRecord {
  id: string;
  commitHash: string;
  label: string;
  messageId: string;
  createdAt: number;
  changedFiles: string[];
}

export interface CompactionMeta {
  compactedMessagesCount: number;
  tokensBefore: number;
  tokensAfter: number;
  method: 'llm' | 'heuristic';
  focusInstruction?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoning?: string;
  toolCalls?: ToolCallRecord[];
  checkpointId?: string;
  appliedAnnotationIds?: string[];
  ragReferences?: RagChunkReference[];
  modelUsed?: string;
  isCompactionSummary?: boolean;
  compactionMeta?: CompactionMeta;
  createdAt: number;
}

export interface PendingApprovalRequest {
  id: string;
  toolCallId: string;
  toolName: string;
  category: 'read' | 'write' | 'safe_command' | 'dangerous_command' | 'mcp';
  summary: string;
  args: Record<string, unknown>;
  diffPreview?: FileDiffSummary;
}

export interface TokenUsage {
  estimatedInputTokens: number;
  contextWindow: number;
  utilization: number;
  compactionCount: number;
}

export interface SessionSummary {
  id: string;
  title: string;
  updatedAt: number;
  messageCount: number;
}

export interface OllamaModelSummary {
  name: string;
  sizeBytes?: number;
  contextWindow?: number;
  family?: string;
  parameterSize?: string;
}

export interface AgentStateSnapshot {
  sessionId: string;
  sessionTitle: string;
  mode: AgentMode;
  isRunning: boolean;
  isCompacting: boolean;
  statusText: string;
  messages: ChatMessage[];
  queue: QueuedPrompt[];
  annotations: LiveAnnotation[];
  checkpoints: CheckpointRecord[];
  pendingApproval: PendingApprovalRequest | null;
  tokenUsage: TokenUsage;
  settings: ExtensionSettings;
  rules: AgentRule[];
  skills: AgentSkill[];
  graphifyStatus: GraphifyStatus;
  ragStatus: RagIndexStatus;
  mcpStatuses: McpServerStatus[];
  sessions: SessionSummary[];
  workspaceName: string;
}

export type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'sendPrompt'; text: string; forceEnqueue?: boolean }
  | { type: 'abortRun' }
  | { type: 'setMode'; mode: AgentMode }
  | { type: 'setLanguage'; language: UiLanguage }
  | { type: 'selectActiveModel'; profileId: string; modelOverride?: string; contextWindowOverride?: number }
  | { type: 'toggleAutoRag'; enabled: boolean }
  | { type: 'indexCodebase'; forceRebuild?: boolean }
  | { type: 'clearRagIndex' }
  | { type: 'removeQueuedPrompt'; id: string }
  | { type: 'moveQueuedPrompt'; id: string; direction: 'up' | 'down' }
  | { type: 'clearQueue' }
  | { type: 'addAnnotation'; text: string; priority: 'next-step' | 'interrupt'; targetMessageId?: string; targetToolCallId?: string }
  | { type: 'dismissAnnotation'; id: string }
  | { type: 'resolveApproval'; requestId: string; approved: boolean; rememberCategory?: boolean; feedbackNote?: string }
  | { type: 'openDiff'; filePath: string; originalContent: string; modifiedContent: string; title?: string }
  | { type: 'restoreCheckpoint'; checkpointId: string }
  | { type: 'diffCheckpoint'; checkpointId: string }
  | { type: 'newSession' }
  | { type: 'loadSession'; sessionId: string }
  | { type: 'deleteSession'; sessionId: string }
  | { type: 'saveSettings'; settings: ExtensionSettings; apiKeys?: Record<string, string> }
  | { type: 'discoverOllamaModels'; baseUrl: string }
  | { type: 'refreshMcp' }
  | { type: 'reloadGraphify' }
  | { type: 'saveRule'; rule: Omit<AgentRule, 'id'> & { id?: string } }
  | { type: 'toggleRule'; id: string; enabled: boolean }
  | { type: 'deleteRule'; id: string }
  | { type: 'saveSkill'; skill: Omit<AgentSkill, 'id'> & { id?: string } }
  | { type: 'toggleSkill'; id: string; enabled: boolean }
  | { type: 'deleteSkill'; id: string }
  | { type: 'searchMentionSuggestions'; kind: 'file' | 'folder'; query: string }
  | { type: 'compactContextNow'; focusInstruction?: string };

export type HostToWebviewMessage =
  | { type: 'stateSync'; state: AgentStateSnapshot }
  | { type: 'streamDelta'; messageId: string; contentDelta?: string; reasoningDelta?: string }
  | { type: 'ollamaModelsDiscovered'; baseUrl: string; models: OllamaModelSummary[]; error?: string }
  | { type: 'mentionSuggestions'; kind: 'file' | 'folder'; items: string[] }
  | { type: 'insertPromptText'; text: string }
  | { type: 'toast'; level: 'info' | 'warning' | 'error'; message: string };
