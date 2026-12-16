import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type * as vscode from 'vscode';
import type { AgentRule, AgentSkill } from '../../shared/protocol';

const GLOBAL_RULES_KEY = 'forgeAgent.globalRules.v1';
const GLOBAL_SKILLS_KEY = 'forgeAgent.globalSkills.v1';

export class RulesAndSkillsManager {
  private rules: AgentRule[] = [];
  private skills: AgentSkill[] = [];
  public constructor(private readonly globalState: vscode.Memento) {}
  public getRules(): AgentRule[] { return this.rules; }
  public getSkills(): AgentSkill[] { return this.skills; }

  public async reload(workspaceRoot: string): Promise<void> {
    const gr = this.globalState.get<AgentRule[]>(GLOBAL_RULES_KEY) ?? [];
    const gs = this.globalState.get<AgentSkill[]>(GLOBAL_SKILLS_KEY) ?? [];
    const wr = workspaceRoot ? await this.loadWorkspaceRules(workspaceRoot) : [];
    const ws = workspaceRoot ? await this.loadWorkspaceSkills(workspaceRoot) : [];
    this.rules = [...wr, ...gr];
    this.skills = [...ws, ...gs];
  }

  public async saveRule(workspaceRoot: string, input: Omit<AgentRule, 'id'> & { id?: string }): Promise<AgentRule> {
    const slug = slugify(input.name) || `rule-${crypto.randomUUID().slice(0, 6)}`;
    const id = input.id ?? `${input.scope}_rule_${slug}_${crypto.randomUUID().slice(0, 4)}`;
    const rule: AgentRule = { id, name: input.name.trim() || slug, description: input.description.trim(), content: input.content.trim(), enabled: input.enabled, scope: input.scope, globs: input.globs.map((g) => g.trim()).filter(Boolean) };
    if (rule.scope === 'workspace' && workspaceRoot) {
      const dir = path.join(workspaceRoot, '.agent', 'rules');
      await fs.mkdir(dir, { recursive: true });
      const existing = this.rules.find((r) => r.id === id && r.filePath);
      const target = existing?.filePath ? path.resolve(workspaceRoot, existing.filePath) : path.join(dir, `${slug}.md`);
      await fs.writeFile(target, serializeFm({ name: rule.name, description: rule.description, globs: rule.globs.join(', '), enabled: String(rule.enabled) }, rule.content), 'utf-8');
      rule.filePath = path.relative(workspaceRoot, target).replace(/\\/g, '/');
    } else {
      rule.scope = 'global';
      const globals = this.globalState.get<AgentRule[]>(GLOBAL_RULES_KEY) ?? [];
      await this.globalState.update(GLOBAL_RULES_KEY, globals.some((r) => r.id === rule.id) ? globals.map((r) => (r.id === rule.id ? rule : r)) : [...globals, rule]);
    }
    await this.reload(workspaceRoot);
    return rule;
  }

  public async toggleRule(workspaceRoot: string, id: string, enabled: boolean): Promise<void> {
    const ex = this.rules.find((r) => r.id === id);
    if (ex) await this.saveRule(workspaceRoot, { ...ex, enabled });
  }

  public async deleteRule(workspaceRoot: string, id: string): Promise<void> {
    const ex = this.rules.find((r) => r.id === id);
    if (!ex) return;
    if (ex.scope === 'workspace' && ex.filePath && workspaceRoot) await fs.unlink(path.resolve(workspaceRoot, ex.filePath)).catch(() => {});
    else await this.globalState.update(GLOBAL_RULES_KEY, (this.globalState.get<AgentRule[]>(GLOBAL_RULES_KEY) ?? []).filter((r) => r.id !== id));
    await this.reload(workspaceRoot);
  }

  public async saveSkill(workspaceRoot: string, input: Omit<AgentSkill, 'id'> & { id?: string }): Promise<AgentSkill> {
    const slug = slugify(input.slug || input.name) || `skill-${crypto.randomUUID().slice(0, 6)}`;
    const id = input.id ?? `${input.scope}_skill_${slug}`;
    const skill: AgentSkill = { id, slug, name: input.name.trim() || slug, description: input.description.trim(), instructions: input.instructions.trim(), triggers: input.triggers.map((t) => t.trim()).filter(Boolean), enabled: input.enabled, scope: input.scope };
    if (skill.scope === 'workspace' && workspaceRoot) {
      const dir = path.join(workspaceRoot, '.agent', 'skills', slug);
      await fs.mkdir(dir, { recursive: true });
      const target = path.join(dir, 'SKILL.md');
      await fs.writeFile(target, serializeFm({ name: skill.name, slug: skill.slug, description: skill.description, triggers: skill.triggers.join(', '), enabled: String(skill.enabled) }, skill.instructions), 'utf-8');
      skill.filePath = path.relative(workspaceRoot, target).replace(/\\/g, '/');
    } else {
      skill.scope = 'global';
      const globals = this.globalState.get<AgentSkill[]>(GLOBAL_SKILLS_KEY) ?? [];
      await this.globalState.update(GLOBAL_SKILLS_KEY, globals.some((s) => s.id === skill.id) ? globals.map((s) => (s.id === skill.id ? skill : s)) : [...globals, skill]);
    }
    await this.reload(workspaceRoot);
    return skill;
  }

  public async toggleSkill(workspaceRoot: string, id: string, enabled: boolean): Promise<void> {
    const ex = this.skills.find((s) => s.id === id);
    if (ex) await this.saveSkill(workspaceRoot, { ...ex, enabled });
  }

  public async deleteSkill(workspaceRoot: string, id: string): Promise<void> {
    const ex = this.skills.find((s) => s.id === id);
    if (!ex) return;
    if (ex.scope === 'workspace' && ex.filePath && workspaceRoot) {
      const abs = path.resolve(workspaceRoot, ex.filePath);
      if (path.basename(abs).toUpperCase() === 'SKILL.MD') await fs.rm(path.dirname(abs), { recursive: true, force: true }).catch(() => {});
      else await fs.unlink(abs).catch(() => {});
    } else {
      await this.globalState.update(GLOBAL_SKILLS_KEY, (this.globalState.get<AgentSkill[]>(GLOBAL_SKILLS_KEY) ?? []).filter((s) => s.id !== id));
    }
    await this.reload(workspaceRoot);
  }

  public findSkillBySlug(slugOrName: string): AgentSkill | undefined {
    const needle = slugOrName.trim().toLowerCase().replace(/^\//, '');
    return this.skills.find((s) => s.enabled && (s.slug.toLowerCase() === needle || s.name.toLowerCase() === needle));
  }

  public buildRulesPromptSection(contextPaths: string[]): string {
    const norm = contextPaths.map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''));
    const active = this.rules.filter((r) => {
      if (!r.enabled || !r.content) return false;
      if (!r.globs.length) return true;
      return r.globs.some((g) => { const re = globRe(g); return norm.some((p) => re.test(p) || re.test(path.posix.basename(p))); });
    });
    if (!active.length) return '';
    return ['## Active Engineering Rules', ...active.map((r) => `### Rule: ${r.name}${r.globs.length ? ` (globs: ${r.globs.join(', ')})` : ' (always)'}\n${r.content}`)].join('\n\n');
  }

  public buildSkillsCatalogSection(): string {
    const enabled = this.skills.filter((s) => s.enabled);
    if (!enabled.length) return '';
    return [
      '## Available Reusable Skills (Progressive Disclosure)',
      'Call the `load_skill` tool with a skill `slug` whenever a user task matches one of these skills:',
      ...enabled.map((s) => `- \`/${s.slug}\` (**${s.name}**): ${s.description || 'Custom skill'}${s.triggers.length ? ` [triggers: ${s.triggers.join(', ')}]` : ''}`),
    ].join('\n');
  }

  private async loadWorkspaceRules(workspaceRoot: string): Promise<AgentRule[]> {
    const dir = path.join(workspaceRoot, '.agent', 'rules');
    const out: AgentRule[] = [];
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!e.isFile() || !e.name.endsWith('.md')) continue;
      const full = path.join(dir, e.name);
      const raw = await fs.readFile(full, 'utf-8').catch(() => '');
      if (!raw.trim()) continue;
      const { meta, body } = parseFm(raw);
      const stem = e.name.replace(/\.md$/i, '');
      out.push({ id: `workspace_rule_${stem}`, name: meta.name || stem, description: meta.description || '', content: body.trim(), enabled: meta.enabled !== 'false', scope: 'workspace', globs: meta.globs ? meta.globs.split(',').map((s) => s.trim()).filter(Boolean) : [], filePath: path.relative(workspaceRoot, full).replace(/\\/g, '/') });
    }
    return out;
  }

  private async loadWorkspaceSkills(workspaceRoot: string): Promise<AgentSkill[]> {
    const dir = path.join(workspaceRoot, '.agent', 'skills');
    const out: AgentSkill[] = [];
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      let target = '';
      let fallback = '';
      if (e.isDirectory()) {
        const f = path.join(dir, e.name, 'SKILL.md');
        try { await fs.access(f); target = f; fallback = slugify(e.name); } catch { continue; }
      } else if (e.isFile() && e.name.endsWith('.md')) { target = path.join(dir, e.name); fallback = slugify(e.name.replace(/\.md$/i, '')); }
      else continue;
      const raw = await fs.readFile(target, 'utf-8').catch(() => '');
      if (!raw.trim()) continue;
      const { meta, body } = parseFm(raw);
      const slug = slugify(meta.slug || fallback);
      out.push({ id: `workspace_skill_${slug}`, slug, name: meta.name || slug, description: meta.description || '', instructions: body.trim(), triggers: meta.triggers ? meta.triggers.split(',').map((s) => s.trim()).filter(Boolean) : [], enabled: meta.enabled !== 'false', scope: 'workspace', filePath: path.relative(workspaceRoot, target).replace(/\\/g, '/') });
    }
    return out;
  }
}

function slugify(v: string): string { return v.trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48); }
function parseFm(raw: string): { meta: Record<string, string>; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta: Record<string, string> = {};
  for (const l of m[1].split(/\r?\n/)) { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, ''); }
  return { meta, body: m[2] };
}
function serializeFm(meta: Record<string, string>, body: string): string { return `---\n${Object.entries(meta).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n\n${body}\n`; }
function globRe(g: string): RegExp {
  const c = g.replace(/\\/g, '/').replace(/^\/+/, '');
  let out = '^';
  for (let i = 0; i < c.length; i++) {
    if (c[i] === '*') { if (c[i + 1] === '*') { out += c[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += c[i + 2] === '/' ? 2 : 1; } else out += '[^/]*'; }
    else if (c[i] === '?') out += '[^/]';
    else if ('+.^$()|[]{}'.includes(c[i])) out += `\\${c[i]}`;
    else out += c[i];
  }
  return new RegExp(`${out}$`, 'i');
}
