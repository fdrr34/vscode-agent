import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionResult } from '../../domain/models';
import type { GraphifyService } from '../graphify/graphifyService';

export class GraphifyOverviewTool implements ITool {
  public readonly name = 'graphify_overview';
  public readonly description = 'Inspect high-level architecture from Graphify (graphify-out/graph.json & GRAPH_REPORT.md): top hub nodes and communities.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { max_hubs: { type: 'number' }, max_communities: { type: 'number' } } };
  public constructor(private readonly graphifyService: GraphifyService) {}
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(): string { return 'Graphify Overview (graphify-out/graph.json)'; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }
  public async execute(args: Record<string, unknown>): Promise<ToolExecutionResult> {
    const st = this.graphifyService.getStatus();
    if (!st.available) return { success: false, output: '', error: st.error || `Graphify not found at ${st.graphPath}.` };
    return { success: true, output: this.graphifyService.getOverview(Number(args.max_hubs) || 15, Number(args.max_communities) || 15) };
  }
}

export class GraphifyQueryTool implements ITool {
  public readonly name = 'graphify_query';
  public readonly description = 'Query Graphify knowledge graph (graphify-out/graph.json) by symbol, file, keyword, or community and traverse N-hop neighbors.';
  public readonly readOnly = true;
  public readonly parameters = {
    type: 'object',
    properties: { query: { type: 'string' }, community: { type: 'string' }, depth: { type: 'number' }, max_nodes: { type: 'number' } },
    required: ['query'],
  };
  public constructor(private readonly graphifyService: GraphifyService) {}
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Graphify Query "${String(a.query ?? a.community ?? '')}"`; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }
  public async execute(args: Record<string, unknown>): Promise<ToolExecutionResult> {
    const st = this.graphifyService.getStatus();
    if (!st.available) return { success: false, output: '', error: st.error || `Graphify not found at ${st.graphPath}.` };
    return { success: true, output: this.graphifyService.queryGraph({ query: String(args.query ?? ''), community: args.community ? String(args.community) : undefined, depth: Number(args.depth) || 1, maxNodes: Number(args.max_nodes) || 25 }) };
  }
}
