import fs from 'node:fs/promises';
import path from 'node:path';

const BUILTIN_IGNORE_PATTERNS = ['.git/**', '.git', 'node_modules/**', '.env', '.env.*', '*.pem', '*.key', '*.p12', '*.pfx', 'id_rsa', 'id_ed25519'];

export class IgnoreService {
  private customMatchers: RegExp[] = [];
  private readonly builtinMatchers = BUILTIN_IGNORE_PATTERNS.map(globToRegExp);

  public async reload(workspaceRoot: string): Promise<void> {
    try {
      const content = await fs.readFile(path.join(workspaceRoot, '.agentignore'), 'utf-8');
      this.customMatchers = content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map(globToRegExp);
    } catch { this.customMatchers = []; }
  }

  public isIgnored(relativePath: string): boolean {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized) return false;
    const fileName = path.posix.basename(normalized);
    return [...this.builtinMatchers, ...this.customMatchers].some((r) => r.test(normalized) || r.test(fileName));
  }
}

function globToRegExp(pattern: string): RegExp {
  const clean = pattern.replace(/\\/g, '/').replace(/^\/+/, '');
  let regexStr = '^';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '*') {
      if (clean[i + 1] === '*') { regexStr += clean[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += clean[i + 2] === '/' ? 2 : 1; }
      else regexStr += '[^/]*';
    } else if (ch === '?') regexStr += '[^/]';
    else if ('+.^$()|[]{}'.includes(ch)) regexStr += `\\${ch}`;
    else regexStr += ch;
  }
  return new RegExp(`${regexStr}$`, 'i');
}
