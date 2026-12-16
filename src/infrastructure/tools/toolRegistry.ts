import type { IMcpClientManager, ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionContext, ToolExecutionResult } from '../../domain/models';
import type { AgentMode, McpToolInfo } from '../../shared/protocol';

class McpToolAdapter implements ITool {
  public readonly name: string; public readonly description: string; public readonly parameters: Record<string, unknown>; public readonly readOnly = false;
  public constructor(private readonly info: McpToolInfo, private readonly manager: IMcpClientManager) {
    this.name = info.qualifiedName; this.description = info.description; this.parameters = info.inputSchema;
  }
  public classifyApproval(): ToolApprovalCategory { return 'mcp'; }
  public summarizeCall(a: Record<string, unknown>): string { return `MCP ${this.info.serverName}.${this.info.name}(${Object.keys(a).join(', ')})`; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }
  public async execute(a: Record<string, unknown>, c: ToolExecutionContext): Promise<ToolExecutionResult> {
    try { return { success: true, output: await this.manager.callTool(this.info.serverId, this.info.name, a, c.signal) }; }
    catch (err) { return { success: false, output: '', error: (err as Error).message }; }
  }
}

export class ToolRegistry {
  private readonly coreTools = new Map<string, ITool>();
  public constructor(tools: ITool[], private readonly mcpManager: IMcpClientManager) { for (const t of tools) this.coreTools.set(t.name, t); }
  public getToolsForMode(mode: AgentMode): ITool[] {
    const core = Array.from(this.coreTools.values());
    if (mode === 'plan') return core.filter((t) => t.readOnly);
    return [...core, ...this.mcpManager.getTools().map((i) => new McpToolAdapter(i, this.mcpManager))];
  }
  public resolveTool(name: string, mode: AgentMode): ITool | undefined { return this.getToolsForMode(mode).find((t) => t.name === name); }
}
