import React, { useState } from 'react';
import { ArrowLeft, BookOpen, Edit3, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import type { AgentRule, AgentSkill, ConfigScope } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

export const RulesSkillsPanel: React.FC<{
  rules: AgentRule[]; skills: AgentSkill[]; t: Translations; onClose: () => void;
  onSaveRule: (rule: Omit<AgentRule, 'id'> & { id?: string }) => void;
  onToggleRule: (id: string, enabled: boolean) => void; onDeleteRule: (id: string) => void;
  onSaveSkill: (skill: Omit<AgentSkill, 'id'> & { id?: string }) => void;
  onToggleSkill: (id: string, enabled: boolean) => void; onDeleteSkill: (id: string) => void;
}> = ({ rules, skills, t, onClose, onSaveRule, onToggleRule, onDeleteRule, onSaveSkill, onToggleSkill, onDeleteSkill }) => {
  const [tab, setTab] = useState<'rules' | 'skills'>('rules');
  const [editingRule, setEditingRule] = useState<(Omit<AgentRule, 'id'> & { id?: string }) | null>(null);
  const [ruleGlobsText, setRuleGlobsText] = useState('');
  const [editingSkill, setEditingSkill] = useState<(Omit<AgentSkill, 'id'> & { id?: string }) | null>(null);
  const [skillTriggersText, setSkillTriggersText] = useState('');

  const submitRule = () => {
    if (!editingRule || !editingRule.name.trim() || !editingRule.content.trim()) return;
    onSaveRule({ ...editingRule, globs: ruleGlobsText.split(',').map((s) => s.trim()).filter(Boolean) });
    setEditingRule(null);
  };
  const submitSkill = () => {
    if (!editingSkill || !editingSkill.name.trim() || !editingSkill.instructions.trim()) return;
    onSaveSkill({ ...editingSkill, triggers: skillTriggersText.split(',').map((s) => s.trim()).filter(Boolean) });
    setEditingSkill(null);
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden bg-navy-950">
      <div className="flex items-center justify-between border-b border-navy-border bg-navy-900/70 px-3 py-2">
        <button type="button" onClick={onClose} className="flex items-center gap-1.5 text-[12px] text-ink-muted hover:text-ink-primary"><ArrowLeft className="h-4 w-4" /><span>{t.backToChat}</span></button>
        <span className="text-[12px] font-semibold text-ink-primary">{t.rulesAndSkills}</span>
      </div>

      <div className="grid grid-cols-2 border-b border-navy-border bg-navy-900/40 text-[12px]">
        <button type="button" onClick={() => setTab('rules')} className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${tab === 'rules' ? 'border-accent-sky font-semibold text-accent-sky' : 'border-transparent text-ink-muted hover:text-ink-primary'}`}><BookOpen className="h-3.5 w-3.5" /><span>{t.rulesTab} ({rules.length})</span></button>
        <button type="button" onClick={() => setTab('skills')} className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${tab === 'skills' ? 'border-accent-amber font-semibold text-accent-amber' : 'border-transparent text-ink-muted hover:text-ink-primary'}`}><Sparkles className="h-3.5 w-3.5" /><span>{t.skillsTab} ({skills.length})</span></button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-[12px]">
        {tab === 'rules' && (
          <>
            {!editingRule ? (
              <button type="button" onClick={() => { setEditingRule({ name: '', description: '', content: '', enabled: true, scope: 'workspace', globs: [] }); setRuleGlobsText(''); }} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-navy-borderStrong py-2.5 text-accent-sky transition-colors hover:border-accent-sky hover:bg-accent-sky/10">
                <Plus className="h-4 w-4" /><span>{t.addRule}</span>
              </button>
            ) : (
              <div className="space-y-2 rounded-xl border border-accent-sky/50 bg-navy-900 p-3">
                <input type="text" dir="auto" value={editingRule.name} onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })} placeholder={t.ruleNamePlaceholder} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1.5" />
                <input type="text" dir="auto" value={editingRule.description} onChange={(e) => setEditingRule({ ...editingRule, description: e.target.value })} placeholder={t.ruleDescPlaceholder} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1.5" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={editingRule.scope} onChange={(e) => setEditingRule({ ...editingRule, scope: e.target.value as ConfigScope })} className="rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1.5 text-[11.5px]">
                    <option value="workspace">{t.scopeWorkspace}</option>
                    <option value="global">{t.scopeGlobal}</option>
                  </select>
                  <input type="text" dir="ltr" value={ruleGlobsText} onChange={(e) => setRuleGlobsText(e.target.value)} placeholder={t.ruleGlobsPlaceholder} className="ltr-block rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1.5 font-mono text-[11px]" />
                </div>
                <textarea rows={5} dir="auto" value={editingRule.content} onChange={(e) => setEditingRule({ ...editingRule, content: e.target.value })} placeholder={t.ruleContentPlaceholder} className="bidi-prose w-full rounded-lg border border-navy-borderStrong bg-navy-950 p-2.5 text-[12px]" />
                <div className="flex justify-end gap-1.5">
                  <button type="button" onClick={() => setEditingRule(null)} className="rounded-lg border border-navy-borderStrong bg-navy-800 px-3 py-1 text-[11.5px]">{t.cancel}</button>
                  <button type="button" disabled={!editingRule.name.trim() || !editingRule.content.trim()} onClick={submitRule} className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-accent-sky to-accent-indigo px-3 py-1 text-[11.5px] font-semibold text-navy-950 disabled:opacity-40"><Save className="h-3.5 w-3.5" /><span>{t.saveItem}</span></button>
                </div>
              </div>
            )}
            {rules.length === 0 ? <div className="py-8 text-center text-[11.5px] text-ink-muted">{t.noRulesYet}</div> : rules.map((r) => (
              <div key={r.id} className="space-y-1 rounded-xl border border-navy-border bg-navy-900/75 p-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" checked={r.enabled} onChange={(e) => onToggleRule(r.id, e.target.checked)} /><span dir="auto" className="bidi-prose truncate font-semibold text-ink-primary">{r.name}</span></label>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="rounded-md bg-navy-950 px-1.5 py-0.5 text-[10px] text-ink-muted">{r.scope === 'workspace' ? '.agent' : 'Global'}</span>
                    <button type="button" onClick={() => { setEditingRule({ ...r }); setRuleGlobsText(r.globs.join(', ')); }} className="rounded p-1 text-ink-muted hover:text-ink-primary"><Edit3 className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => onDeleteRule(r.id)} className="rounded p-1 text-ink-muted hover:text-accent-rose"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                {r.description && <div dir="auto" className="bidi-prose text-[11px] text-ink-muted">{r.description}</div>}
                <div className="ltr-block font-mono text-[10px] text-accent-sky/90">{r.globs.length ? r.globs.join(', ') : t.alwaysActive}{r.filePath ? ` · ${r.filePath}` : ''}</div>
              </div>
            ))}
          </>
        )}

        {tab === 'skills' && (
          <>
            {!editingSkill ? (
              <button type="button" onClick={() => { setEditingSkill({ name: '', slug: '', description: '', instructions: '', triggers: [], enabled: true, scope: 'workspace' }); setSkillTriggersText(''); }} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-navy-borderStrong py-2.5 text-accent-amber transition-colors hover:border-accent-amber hover:bg-accent-amber/10">
                <Plus className="h-4 w-4" /><span>{t.addSkill}</span>
              </button>
            ) : (
              <div className="space-y-2 rounded-xl border border-accent-amber/50 bg-navy-900 p-3">
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" dir="auto" value={editingSkill.name} onChange={(e) => setEditingSkill({ ...editingSkill, name: e.target.value })} placeholder={t.skillNamePlaceholder} className="rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1.5" />
                  <input type="text" dir="ltr" value={editingSkill.slug} onChange={(e) => setEditingSkill({ ...editingSkill, slug: e.target.value })} placeholder={t.skillSlugPlaceholder} className="ltr-block rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1.5 font-mono text-[11.5px]" />
                </div>
                <input type="text" dir="auto" value={editingSkill.description} onChange={(e) => setEditingSkill({ ...editingSkill, description: e.target.value })} placeholder={t.skillDescPlaceholder} className="w-full rounded-lg border border-navy-borderStrong bg-navy-950 px-2.5 py-1.5" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={editingSkill.scope} onChange={(e) => setEditingSkill({ ...editingSkill, scope: e.target.value as ConfigScope })} className="rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1.5 text-[11.5px]">
                    <option value="workspace">{t.scopeWorkspace}</option>
                    <option value="global">{t.scopeGlobal}</option>
                  </select>
                  <input type="text" dir="auto" value={skillTriggersText} onChange={(e) => setSkillTriggersText(e.target.value)} placeholder={t.skillTriggersPlaceholder} className="rounded-lg border border-navy-borderStrong bg-navy-950 px-2 py-1.5 text-[11px]" />
                </div>
                <textarea rows={6} dir="auto" value={editingSkill.instructions} onChange={(e) => setEditingSkill({ ...editingSkill, instructions: e.target.value })} placeholder={t.skillInstructionsPlaceholder} className="bidi-prose w-full rounded-lg border border-navy-borderStrong bg-navy-950 p-2.5 text-[12px]" />
                <div className="flex justify-end gap-1.5">
                  <button type="button" onClick={() => setEditingSkill(null)} className="rounded-lg border border-navy-borderStrong bg-navy-800 px-3 py-1 text-[11.5px]">{t.cancel}</button>
                  <button type="button" disabled={!editingSkill.name.trim() || !editingSkill.instructions.trim()} onClick={submitSkill} className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-accent-sky to-accent-indigo px-3 py-1 text-[11.5px] font-semibold text-navy-950 disabled:opacity-40"><Save className="h-3.5 w-3.5" /><span>{t.saveItem}</span></button>
                </div>
              </div>
            )}
            {skills.length === 0 ? <div className="py-8 text-center text-[11.5px] text-ink-muted">{t.noSkillsYet}</div> : skills.map((sk) => (
              <div key={sk.id} className="space-y-1 rounded-xl border border-navy-border bg-navy-900/75 p-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex min-w-0 flex-1 items-center gap-2">
                    <input type="checkbox" checked={sk.enabled} onChange={(e) => onToggleSkill(sk.id, e.target.checked)} />
                    <span className="ltr-block rounded-md bg-accent-amber/15 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-accent-amber">/{sk.slug}</span>
                    <span dir="auto" className="bidi-prose truncate font-semibold text-ink-primary">{sk.name}</span>
                  </label>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="rounded-md bg-navy-950 px-1.5 py-0.5 text-[10px] text-ink-muted">{sk.scope === 'workspace' ? '.agent' : 'Global'}</span>
                    <button type="button" onClick={() => { setEditingSkill({ ...sk }); setSkillTriggersText(sk.triggers.join(', ')); }} className="rounded p-1 text-ink-muted hover:text-ink-primary"><Edit3 className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => onDeleteSkill(sk.id)} className="rounded p-1 text-ink-muted hover:text-accent-rose"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
                {sk.description && <div dir="auto" className="bidi-prose text-[11px] text-ink-muted">{sk.description}</div>}
                {sk.filePath && <div className="ltr-block font-mono text-[10px] text-ink-muted/80">{sk.filePath}</div>}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
