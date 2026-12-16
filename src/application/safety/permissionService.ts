import crypto from 'node:crypto';
import type { ToolApprovalCategory } from '../../domain/models';
import type { AutoApproveConfig, FileDiffSummary, PendingApprovalRequest } from '../../shared/protocol';

export interface ApprovalDecision { approved: boolean; rememberCategory?: boolean; feedbackNote?: string; }

export class PermissionService {
  private pending: PendingApprovalRequest | null = null;
  private resolver: ((d: ApprovalDecision) => void) | null = null;
  public constructor(private readonly onChange: () => void) {}
  public getPendingRequest(): PendingApprovalRequest | null { return this.pending; }
  public isAutoApproved(cat: ToolApprovalCategory, cfg: AutoApproveConfig): boolean {
    if (cat === 'read') return cfg.readFiles;
    if (cat === 'write') return cfg.writeFiles;
    if (cat === 'safe_command') return cfg.safeCommands;
    if (cat === 'dangerous_command') return cfg.dangerousCommands;
    return cfg.mcpTools;
  }
  public requestApproval(p: { toolCallId: string; toolName: string; category: ToolApprovalCategory; summary: string; args: Record<string, unknown>; diffPreview?: FileDiffSummary; signal: AbortSignal }): Promise<ApprovalDecision> {
    this.pending = { id: `appr_${crypto.randomUUID().slice(0, 8)}`, toolCallId: p.toolCallId, toolName: p.toolName, category: p.category, summary: p.summary, args: p.args, diffPreview: p.diffPreview };
    this.onChange();
    return new Promise((resolve) => {
      const done = (d: ApprovalDecision) => { p.signal.removeEventListener('abort', onAb); this.pending = null; this.resolver = null; this.onChange(); resolve(d); };
      const onAb = () => done({ approved: false, feedbackNote: 'Aborted.' });
      p.signal.addEventListener('abort', onAb, { once: true });
      this.resolver = done;
    });
  }
  public resolvePending(id: string, d: ApprovalDecision): boolean { if (!this.pending || this.pending.id !== id || !this.resolver) return false; this.resolver(d); return true; }
  public cancelPending(): void { if (this.resolver) this.resolver({ approved: false, feedbackNote: 'Cancelled.' }); }
}
