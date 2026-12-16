import type { ITool } from '../../domain/interfaces';
import type { LlmToolDefinition, ToolApprovalCategory, ToolExecutionResult } from '../../domain/models';
import type { RulesAndSkillsManager } from '../rules/rulesAndSkillsManager';

export class LoadSkillTool implements ITool {
  public readonly name = 'load_skill';
  public readonly description = 'Load the full step-by-step instructions of a registered Agent Skill by its slug.';
  public readonly readOnly = true;
  public readonly parameters = { type: 'object', properties: { slug: { type: 'string' } }, required: ['slug'] };
  public constructor(private readonly rulesAndSkills: RulesAndSkillsManager) {}
  public classifyApproval(): ToolApprovalCategory { return 'read'; }
  public summarizeCall(a: Record<string, unknown>): string { return `Load Skill /${String(a.slug ?? '')}`; }
  public toLlmDefinition(): LlmToolDefinition { return { name: this.name, description: this.description, parameters: this.parameters }; }
  public async execute(args: Record<string, unknown>): Promise<ToolExecutionResult> {
    const slug = String(args.slug ?? '').trim();
    if (!slug) return { success: false, output: '', error: 'Missing slug' };
    const sk = this.rulesAndSkills.findSkillBySlug(slug);
    if (!sk) return { success: false, output: '', error: `Skill "${slug}" not found.` };
    return { success: true, output: `<loaded_skill slug="${sk.slug}" name="${sk.name}">\n${sk.instructions}\n</loaded_skill>` };
  }
}
