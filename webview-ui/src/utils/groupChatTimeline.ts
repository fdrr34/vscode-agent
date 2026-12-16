import type { ChatMessage, ToolCallRecord } from '../../../src/shared/protocol';

export interface ExecutionStepEntry {
  messageId: string;
  kind: 'reasoning' | 'note' | 'tool' | 'annotation';
  text?: string;
  toolCall?: ToolCallRecord;
}

export type ChatTimelineItem =
  | { kind: 'compaction'; id: string; message: ChatMessage }
  | { kind: 'user'; id: string; message: ChatMessage }
  | {
      kind: 'assistant-turn';
      id: string;
      steps: ExecutionStepEntry[];
      finalMessage?: ChatMessage;
      isActiveTurn: boolean;
      toolCount: number;
      editedFilesCount: number;
      hasError: boolean;
      modelUsed?: string;
      lastMessageId: string;
    };

/**
 * Separates user-assistant conversation from intermediate multi-step agent execution traces.
 * Consecutive assistant tool/reasoning turns + live annotations are grouped into a single
 * collapsible `ExecutionStepsBlock`, while the final clean response renders as a chat reply.
 */
export function groupChatTimeline(
  messages: ChatMessage[],
  isRunning: boolean,
): ChatTimelineItem[] {
  const items: ChatTimelineItem[] = [];
  let i = 0;

  while (i < messages.length) {
    const msg = messages[i];

    if (msg.role === 'system' && msg.isCompactionSummary) {
      items.push({ kind: 'compaction', id: msg.id, message: msg });
      i++;
      continue;
    }

    if (msg.role === 'user') {
      items.push({ kind: 'user', id: msg.id, message: msg });
      i++;
      continue;
    }

    // Collect consecutive assistant + mid-run system (live annotation) messages into one cohesive turn
    const group: ChatMessage[] = [];
    while (
      i < messages.length &&
      messages[i].role !== 'user' &&
      !(messages[i].role === 'system' && messages[i].isCompactionSummary)
    ) {
      group.push(messages[i]);
      i++;
    }

    const isLastGroup = i === messages.length;
    const isActiveTurn = isRunning && isLastGroup;

    // Identify if the last message in the group is the clean final assistant reply (no tool calls)
    const lastMsg = group[group.length - 1];
    const hasFinalReply =
      lastMsg.role === 'assistant' &&
      (!lastMsg.toolCalls || lastMsg.toolCalls.length === 0) &&
      lastMsg.content.trim().length > 0;

    const finalMessage = hasFinalReply ? lastMsg : undefined;
    const steps: ExecutionStepEntry[] = [];
    let toolCount = 0;
    const editedFiles = new Set<string>();
    let hasError = false;
    let modelUsed: string | undefined;

    for (let idx = 0; idx < group.length; idx++) {
      const m = group[idx];
      const isFinal = finalMessage && m.id === finalMessage.id;

      if (m.modelUsed) modelUsed = m.modelUsed;

      if (m.role === 'system') {
        steps.push({
          messageId: m.id,
          kind: 'annotation',
          text: m.content,
        });
        continue;
      }

      if (m.reasoning && m.reasoning.trim().length > 0) {
        steps.push({
          messageId: m.id,
          kind: 'reasoning',
          text: m.reasoning.trim(),
        });
      }

      // Intermediate assistant prose (before tool execution) goes inside the collapsible execution trace
      if (!isFinal && m.content.trim().length > 0) {
        steps.push({
          messageId: m.id,
          kind: 'note',
          text: m.content.trim(),
        });
      }

      for (const tc of m.toolCalls ?? []) {
        toolCount++;
        if (tc.status === 'failed' || tc.status === 'denied') hasError = true;
        if (tc.diff?.filePath) editedFiles.add(tc.diff.filePath);
        steps.push({
          messageId: m.id,
          kind: 'tool',
          toolCall: tc,
        });
      }
    }

    items.push({
      kind: 'assistant-turn',
      id: `turn_${group[0].id}`,
      steps,
      finalMessage,
      isActiveTurn,
      toolCount,
      editedFilesCount: editedFiles.size,
      hasError,
      modelUsed,
      lastMessageId: lastMsg.id,
    });
  }

  return items;
}
