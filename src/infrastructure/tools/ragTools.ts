import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionResult } from '../../domain/models';
import type { RagIndexService } from '../rag/ragIndexService';
import type { SettingsManager } from '../storage/settingsManager';

export class RagSearchTool implements ITool {
  public readonly name = 'rag_search';
  public readonly description =
    'Semantically & lexically search the indexed codebase (Hybrid RAG: BM25 + Vector Embeddings) to find the most relevant code chunks, functions, classes, and file line ranges.';
  public readonly readOnly = true;
  public readonly parameters = {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Natural language or code concept query to retrieve relevant codebase chunks.' },
      top_k: { type: 'number', description: 'Number of chunks to return (default: 6, max: 14).' },
      path_filter: { type: 'string', description: 'Optional path substring to restrict search (e.g., "src/application").' },
    },
    required: ['query'],
  };

  public constructor(
    private readonly ragService: RagIndexService,
    private readonly settingsManager: SettingsManager,
  ) {}

  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(args: Record<string, unknown>): string { return `RAG Search "${String(args.query ?? '')}"`; }
  public toLlmDefinition(): LlmToolDefinition {
    return { name: this.name, description: this.description, parameters: this.parameters };
  }

  public async execute(args: Record<string, unknown>): Promise<ToolExecutionResult> {
    const query = String(args.query ?? '').trim();
    if (!query) return { success: false, output: '', error: 'Missing required parameter: query' };

    const status = this.ragService.getStatus();
    if (!status.indexed || status.chunkCount === 0) {
      return {
        success: false,
        output: '',
        error: 'Codebase RAG index is empty. Ask the user to click Index Codebase or use search_files instead.',
      };
    }

    const ragConfig = this.settingsManager.getRawSettings().rag;
    const hits = await this.ragService.search(
      query,
      ragConfig,
      Number(args.top_k) || ragConfig.topK,
      args.path_filter ? String(args.path_filter) : undefined,
    );

    if (hits.length === 0) {
      return { success: true, output: `No indexed codebase chunks matched "${query}".` };
    }

    const formatted = hits
      .map(
        (h, i) =>
          `[${i + 1}] ${h.filePath}:${h.startLine}-${h.endLine}${h.symbol ? ` (${h.symbol})` : ''} [score=${h.score}]\n${h.content}`,
      )
      .join('\n\n---\n\n');

    return { success: true, output: formatted };
  }
}
