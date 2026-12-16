import fs from 'node:fs/promises';
import path from 'node:path';
import type { ISessionRepository, StoredSession } from '../../domain/interfaces';
import type { SessionSummary } from '../../shared/protocol';

export class FileSessionRepository implements ISessionRepository {
  private readonly sessionsDir: string;
  public constructor(globalStoragePath: string) { this.sessionsDir = path.join(globalStoragePath, 'sessions'); }

  public async listSessions(): Promise<SessionSummary[]> {
    await fs.mkdir(this.sessionsDir, { recursive: true });
    const summaries: SessionSummary[] = [];
    for (const file of await fs.readdir(this.sessionsDir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(await fs.readFile(path.join(this.sessionsDir, file), 'utf-8')) as StoredSession;
        summaries.push({ id: parsed.id, title: parsed.title, updatedAt: parsed.updatedAt, messageCount: parsed.messages.length });
      } catch { /* skip */ }
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  public async loadSession(id: string): Promise<StoredSession | null> {
    try { return JSON.parse(await fs.readFile(this.getFilePath(id), 'utf-8')) as StoredSession; } catch { return null; }
  }
  public async saveSession(session: StoredSession): Promise<void> {
    await fs.mkdir(this.sessionsDir, { recursive: true });
    await fs.writeFile(this.getFilePath(session.id), JSON.stringify(session, null, 2), 'utf-8');
  }
  public async deleteSession(id: string): Promise<void> { await fs.unlink(this.getFilePath(id)).catch(() => {}); }
  private getFilePath(id: string): string { return path.join(this.sessionsDir, `${id.replace(/[^a-zA-Z0-9_-]/g, '')}.json`); }
}
