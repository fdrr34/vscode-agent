import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ICheckpointManager } from '../../domain/interfaces';
import type { CheckpointRecord } from '../../shared/protocol';

const execFileAsync = promisify(execFile);

export class ShadowCheckpointManager implements ICheckpointManager {
  private readonly shadowGitDir: string;
  private initialized = false;

  public constructor(private readonly workspaceRoot: string, globalStoragePath: string) {
    const wsHash = crypto.createHash('sha256').update(workspaceRoot).digest('hex').slice(0, 12);
    this.shadowGitDir = path.join(globalStoragePath, 'shadow-checkpoints', wsHash);
  }

  public async createCheckpoint(label: string, messageId: string): Promise<CheckpointRecord | null> {
    if (!this.workspaceRoot) return null;
    try {
      await this.ensureInitialized();
      await this.git(['add', '-A']);
      const status = await this.git(['status', '--porcelain']);
      const changedFiles = status.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.slice(3).trim());
      if (changedFiles.length === 0 && (await this.hasAnyCommit())) {
        const headHash = (await this.git(['rev-parse', 'HEAD'])).trim();
        return { id: `chk_${crypto.randomUUID().slice(0, 8)}`, commitHash: headHash, label, messageId, createdAt: Date.now(), changedFiles: [] };
      }
      await this.git(['commit', '--allow-empty', '--no-verify', '-m', `Forge Checkpoint: ${label}`]);
      const commitHash = (await this.git(['rev-parse', 'HEAD'])).trim();
      return { id: `chk_${crypto.randomUUID().slice(0, 8)}`, commitHash, label, messageId, createdAt: Date.now(), changedFiles };
    } catch { return null; }
  }

  public async restoreCheckpoint(checkpoint: CheckpointRecord): Promise<string[]> {
    await this.ensureInitialized();
    const affected = (await this.getChangedFilesSince(checkpoint)).map((d) => d.filePath);
    await this.git(['checkout', checkpoint.commitHash, '--', '.']);
    await this.git(['clean', '-fd', '--exclude=.git', '--exclude=node_modules']);
    return affected;
  }

  public async getChangedFilesSince(checkpoint: CheckpointRecord): Promise<Array<{ filePath: string; originalContent: string; modifiedContent: string }>> {
    await this.ensureInitialized();
    await this.git(['add', '-A']);
    const files = (await this.git(['diff', '--name-only', checkpoint.commitHash])).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const results: Array<{ filePath: string; originalContent: string; modifiedContent: string }> = [];
    for (const relPath of files) {
      const originalContent = await this.git(['show', `${checkpoint.commitHash}:${relPath}`]).catch(() => '');
      const modifiedContent = await fs.readFile(path.join(this.workspaceRoot, relPath), 'utf-8').catch(() => '');
      results.push({ filePath: relPath, originalContent, modifiedContent });
    }
    return results;
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await fs.mkdir(this.shadowGitDir, { recursive: true });
    try { await fs.access(path.join(this.shadowGitDir, 'HEAD')); } catch {
      await execFileAsync('git', ['init', '--bare', this.shadowGitDir]);
      await this.git(['config', 'user.name', 'Forge Code Agent']);
      await this.git(['config', 'user.email', 'forge-agent@local']);
      await this.git(['config', 'core.autocrlf', 'false']);
      const excludePath = path.join(this.shadowGitDir, 'info', 'exclude');
      await fs.mkdir(path.dirname(excludePath), { recursive: true });
      await fs.writeFile(excludePath, ['.git/', 'node_modules/', 'dist/', 'build/', '.next/', '*.vsix'].join('\n'), 'utf-8');
    }
    this.initialized = true;
  }

  private async hasAnyCommit(): Promise<boolean> {
    try { await this.git(['rev-parse', '--verify', 'HEAD']); return true; } catch { return false; }
  }

  private async git(args: string[]): Promise<string> {
    const { stdout } = await execFileAsync('git', [`--git-dir=${this.shadowGitDir}`, `--work-tree=${this.workspaceRoot}`, ...args], {
      cwd: this.workspaceRoot, maxBuffer: 20 * 1024 * 1024,
    });
    return stdout;
  }
}
