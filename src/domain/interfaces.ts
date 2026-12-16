import type {
  ChatMessage, CheckpointRecord, LiveAnnotation, McpServerConfig,
  McpServerStatus, McpToolInfo, OllamaModelSummary, SessionSummary,
} from '../shared/protocol';
import type {
  LlmChatRequest, LlmStreamChunk, LlmToolDefinition,
  ToolApprovalCategory, ToolExecutionContext, ToolExecutionResult,
} from './models';

export interface ILlmProvider { streamChat(request: LlmChatRequest): AsyncGenerator<LlmStreamChunk, void, unknown>; }
export interface IOllamaDiscoveryService { discoverModels(baseUrl: string, signal?: AbortSignal): Promise<OllamaModelSummary[]>; }
export interface ITool {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly readOnly: boolean;
  classifyApproval(args: Record<string, unknown>, safePrefixes: string[]): ToolApprovalCategory;
  summarizeCall(args: Record<string, unknown>): string;
  previewDiff?(args: Record<string, unknown>, workspaceRoot: string): Promise<ToolExecutionResult['diff']>;
  execute(args: Record<string, unknown>, context: ToolExecutionContext): Promise<ToolExecutionResult>;
  toLlmDefinition(): LlmToolDefinition;
}
export interface ISecretStore {
  getApiKey(profileId: string): Promise<string | undefined>;
  setApiKey(profileId: string, value: string): Promise<void>;
  deleteApiKey(profileId: string): Promise<void>;
  hasApiKey(profileId: string): Promise<boolean>;
}
export interface StoredSession {
  id: string; title: string; createdAt: number; updatedAt: number;
  messages: ChatMessage[]; annotations: LiveAnnotation[]; checkpoints: CheckpointRecord[]; compactionCount: number;
}
export interface ISessionRepository {
  listSessions(): Promise<SessionSummary[]>;
  loadSession(id: string): Promise<StoredSession | null>;
  saveSession(session: StoredSession): Promise<void>;
  deleteSession(id: string): Promise<void>;
}
export interface ICheckpointManager {
  createCheckpoint(label: string, messageId: string): Promise<CheckpointRecord | null>;
  restoreCheckpoint(checkpoint: CheckpointRecord): Promise<string[]>;
  getChangedFilesSince(checkpoint: CheckpointRecord): Promise<Array<{ filePath: string; originalContent: string; modifiedContent: string }>>;
}
export interface IMcpClientManager {
  syncServers(configs: McpServerConfig[]): Promise<void>;
  getStatuses(): McpServerStatus[];
  getTools(): McpToolInfo[];
  callTool(serverId: string, toolName: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string>;
  dispose(): Promise<void>;
}
