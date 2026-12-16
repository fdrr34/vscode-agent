import type { FileDiffSummary, ProviderProfile } from '../shared/protocol';

export interface LlmToolCall { id: string; name: string; arguments: Record<string, unknown>; }
export interface LlmMessage { role: 'system' | 'user' | 'assistant' | 'tool'; content: string; toolCalls?: LlmToolCall[]; toolCallId?: string; toolName?: string; }
export interface LlmToolDefinition { name: string; description: string; parameters: Record<string, unknown>; }
export interface LlmStreamChunk { contentDelta?: string; reasoningDelta?: string; toolCalls?: LlmToolCall[]; done?: boolean; promptTokens?: number; completionTokens?: number; }
export interface LlmChatRequest { messages: LlmMessage[]; tools: LlmToolDefinition[]; signal: AbortSignal; profile: ProviderProfile; }
export type ToolApprovalCategory = 'read' | 'write' | 'safe_command' | 'dangerous_command' | 'mcp';
export interface ToolExecutionContext { workspaceRoot: string; signal: AbortSignal; onProgress?: (text: string) => void; }
export interface ToolExecutionResult { success: boolean; output: string; error?: string; diff?: FileDiffSummary; mutatedFiles?: string[]; }
