import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Compass,
  Database,
  FileCode2,
  Folder,
  GitBranch,
  ListPlus,
  Minimize2,
  Network,
  Send,
  Slash,
  Sparkles,
  Square,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import type {
  AgentMode,
  AgentSkill,
  OllamaModelSummary,
  ProviderProfile,
  RagIndexStatus,
} from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';
import { ModelSwitcherPopover } from './ModelSwitcherPopover';

interface PopupOption {
  id: string;
  label: string;
  subtitle?: string;
  mono?: boolean;
  icon?: React.ReactNode;
  onSelect: () => void;
}

interface ComposerProps {
  value: string;
  isRunning: boolean;
  mode: AgentMode;
  profiles: ProviderProfile[];
  activeProfileId: string;
  discoveredOllama: { baseUrl: string; models: OllamaModelSummary[]; error?: string } | null;
  skills: AgentSkill[];
  autoRagEnabled: boolean;
  ragStatus: RagIndexStatus;
  mentionSuggestions: { kind: 'file' | 'folder'; items: string[] } | null;
  t: Translations;
  onChange: (v: string) => void;
  onSend: (text: string, forceEnqueue?: boolean) => void;
  onAbort: () => void;
  onSetMode: (mode: AgentMode) => void;
  onSelectModel: (profileId: string, modelOverride?: string, contextWindowOverride?: number) => void;
  onDiscoverOllama: (baseUrl: string) => void;
  onToggleAutoRag: (enabled: boolean) => void;
  onOpenSettings: () => void;
  onRequestMentionSuggestions: (kind: 'file' | 'folder', query: string) => void;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  isRunning,
  mode,
  profiles,
  activeProfileId,
  discoveredOllama,
  skills,
  autoRagEnabled,
  ragStatus,
  mentionSuggestions,
  t,
  onChange,
  onSend,
  onAbort,
  onSetMode,
  onSelectModel,
  onDiscoverOllama,
  onToggleAutoRag,
  onOpenSettings,
  onRequestMentionSuggestions,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [popup, setPopup] = useState<'none' | 'mention-root' | 'file' | 'folder' | 'slash'>('none');
  const [slashFilter, setSlashFilter] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(168, Math.max(46, textareaRef.current.scrollHeight))}px`;
  }, [value]);

  const handleChange = (v: string) => {
    onChange(v);
    const fm = v.match(/(?:^|\s)@file:([^\s]*)$/);
    const dm = v.match(/(?:^|\s)@folder:([^\s]*)$/);
    const sm = v.match(/(?:^|\s)\/([a-zA-Z0-9\u0600-\u06FF_-]*)$/);
    if (fm) {
      setPopup('file');
      setSelectedIndex(0);
      onRequestMentionSuggestions('file', fm[1]);
    } else if (dm) {
      setPopup('folder');
      setSelectedIndex(0);
      onRequestMentionSuggestions('folder', dm[1]);
    } else if (/(?:^|\s)@$/.test(v)) {
      setPopup('mention-root');
      setSelectedIndex(0);
    } else if (sm) {
      setPopup('slash');
      setSlashFilter(sm[1].toLowerCase());
      setSelectedIndex(0);
    } else {
      setPopup('none');
    }
  };

  const insertToken = (rep: string, pat: RegExp) => {
    onChange(value.replace(pat, (m) => `${m.startsWith(' ') ? ' ' : ''}${rep}`));
    if (rep === '@file:' || rep === '@folder:') {
      const k = rep === '@file:' ? 'file' : 'folder';
      setPopup(k);
      setSelectedIndex(0);
      onRequestMentionSuggestions(k, '');
    } else {
      setPopup('none');
      setSelectedIndex(0);
    }
    textareaRef.current?.focus();
  };

  // Build unified keyboard-navigable popup items list
  const popupItems = useMemo<PopupOption[]>(() => {
    if (popup === 'mention-root') {
      return [
        {
          id: 'at-codebase',
          label: '@codebase',
          subtitle: 'RAG Search',
          mono: true,
          icon: <Database className="h-3.5 w-3.5 text-accent-emerald" />,
          onSelect: () => insertToken('@codebase ', /(?:^|\s)@$/),
        },
        {
          id: 'at-file',
          label: '@file:',
          subtitle: 'Attach file',
          mono: true,
          icon: <FileCode2 className="h-3.5 w-3.5 text-accent-sky" />,
          onSelect: () => insertToken('@file:', /(?:^|\s)@$/),
        },
        {
          id: 'at-folder',
          label: '@folder:',
          subtitle: 'Attach folder',
          mono: true,
          icon: <Folder className="h-3.5 w-3.5 text-accent-amber" />,
          onSelect: () => insertToken('@folder:', /(?:^|\s)@$/),
        },
        {
          id: 'at-graph',
          label: '@graph',
          subtitle: 'graphify-out/graph.json',
          mono: true,
          icon: <Network className="h-3.5 w-3.5 text-accent-violet" />,
          onSelect: () => insertToken('@graph ', /(?:^|\s)@$/),
        },
        {
          id: 'at-problems',
          label: '@problems',
          subtitle: 'Diagnostics',
          mono: true,
          icon: <TriangleAlert className="h-3.5 w-3.5 text-accent-rose" />,
          onSelect: () => insertToken('@problems ', /(?:^|\s)@$/),
        },
        {
          id: 'at-git',
          label: '@git',
          subtitle: 'Status & Diff',
          mono: true,
          icon: <GitBranch className="h-3.5 w-3.5 text-accent-sky" />,
          onSelect: () => insertToken('@git ', /(?:^|\s)@$/),
        },
      ];
    }

    if (popup === 'file' || popup === 'folder') {
      const list = mentionSuggestions?.kind === popup ? mentionSuggestions.items : [];
      return list.map((it) => ({
        id: `${popup}-${it}`,
        label: it,
        mono: true,
        icon:
          popup === 'file' ? (
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-accent-sky/80" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-accent-amber/80" />
          ),
        onSelect: () =>
          insertToken(
            `@${popup}:${it} `,
            popup === 'file' ? /(?:^|\s)@file:[^\s]*$/ : /(?:^|\s)@folder:[^\s]*$/,
          ),
      }));
    }

    if (popup === 'slash') {
      const slashPat = /(?:^|\s)\/[a-zA-Z0-9\u0600-\u06FF_-]*$/;
      const list: PopupOption[] = [];
      if (!slashFilter || 'compact'.includes(slashFilter)) {
        list.push({
          id: 'slash-compact',
          label: '/compact',
          subtitle: t.compactNow,
          mono: true,
          icon: <Minimize2 className="h-3.5 w-3.5 text-accent-sky" />,
          onSelect: () => insertToken('/compact ', slashPat),
        });
      }
      if (!slashFilter || 'index'.includes(slashFilter)) {
        list.push({
          id: 'slash-index',
          label: '/index',
          subtitle: t.ragIndexNow,
          mono: true,
          icon: <Database className="h-3.5 w-3.5 text-accent-emerald" />,
          onSelect: () => insertToken('/index', slashPat),
        });
      }
      for (const sk of skills) {
        if (
          sk.enabled &&
          (!slashFilter ||
            sk.slug.toLowerCase().includes(slashFilter) ||
            sk.name.toLowerCase().includes(slashFilter))
        ) {
          list.push({
            id: `slash-${sk.id}`,
            label: `/${sk.slug}`,
            subtitle: sk.name,
            mono: true,
            icon: <Sparkles className="h-3.5 w-3.5 text-accent-amber" />,
            onSelect: () => insertToken(`/${sk.slug} `, slashPat),
          });
        }
      }
      return list;
    }

    return [];
  }, [popup, mentionSuggestions, slashFilter, skills, value, t]);

  // Keep selectedIndex within bounds & auto-scroll active item into view
  useEffect(() => {
    if (selectedIndex >= popupItems.length) {
      setSelectedIndex(0);
    }
  }, [popupItems.length, selectedIndex]);

  useEffect(() => {
    if (popup !== 'none' && itemRefs.current[selectedIndex]) {
      itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, popup]);

  const submit = (enqueue = false) => {
    if (!value.trim()) return;
    onSend(value.trim(), enqueue);
    onChange('');
    setPopup('none');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (popup !== 'none' && popupItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % popupItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + popupItems.length) % popupItems.length);
        return;
      }
      if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        popupItems[selectedIndex]?.onSelect();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setPopup('none');
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit(false);
    } else if (e.key === 'Escape') {
      setPopup('none');
    }
  };

  return (
    <div className="relative border-t border-navy-border bg-navy-950 px-3 py-2.5">
      {/* Keyboard-Navigable @ Mention & / Slash Popover */}
      {popup !== 'none' && (
        <div className="animate-fade-up absolute inset-x-3 bottom-full z-40 mb-2 overflow-hidden rounded-xl border border-navy-borderStrong bg-navy-900/98 shadow-popover backdrop-blur-md">
          <div className="max-h-52 space-y-0.5 overflow-y-auto p-1.5 text-[12px]">
            {popupItems.length === 0 ? (
              <div className="px-2.5 py-2 text-center text-[11px] text-ink-muted">...</div>
            ) : (
              popupItems.map((item, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onMouseDown={(e) => {
                      // Prevent textarea blur before selection
                      e.preventDefault();
                      item.onSelect();
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start transition-colors ${
                      active
                        ? 'bg-navy-800 text-ink-primary ring-1 ring-accent-sky/45'
                        : 'text-ink-secondary hover:bg-navy-850'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {item.icon}
                      <span
                        className={`truncate ${
                          item.mono ? 'ltr-block font-mono text-[11.5px] font-medium' : ''
                        }`}
                      >
                        {item.label}
                      </span>
                    </span>
                    {item.subtitle && (
                      <span className="shrink-0 truncate text-[10.5px] text-ink-muted">
                        {item.subtitle}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
          {popupItems.length > 0 && (
            <div className="border-t border-navy-border bg-navy-950/80 px-2.5 py-1 text-[10px] text-ink-muted">
              {t.kbNavHint}
            </div>
          )}
        </div>
      )}

      {/* Main Obsidian-Navy Composer Card */}
      <div className="navy-surface rounded-xl border border-navy-borderStrong transition-all focus-within:border-accent-sky/55 focus-within:shadow-glow">
        <textarea
          ref={textareaRef}
          dir="auto"
          rows={2}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isRunning ? t.composerBusyPlaceholder : t.composerPlaceholder}
          className="bidi-prose w-full resize-none bg-transparent px-3 pt-2.5 pb-1.5 text-[13px] text-ink-primary placeholder:text-ink-muted/70 focus:outline-none"
        />

        {/* Bottom Control Row: Plan/Act Switch + Model Switcher + Auto-RAG + @ / + Send */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-navy-border/80 px-2 py-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {/* Compact Plan / Act Switch right next to Model Selector */}
            <div className="flex items-center rounded-lg border border-navy-border bg-navy-950 p-0.5">
              <button
                type="button"
                title={t.planHint}
                onClick={() => onSetMode('plan')}
                className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-all ${
                  mode === 'plan'
                    ? 'bg-accent-sky/20 text-accent-sky ring-1 ring-accent-sky/40'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                <Compass className="h-3 w-3" />
                <span>{t.planMode}</span>
              </button>
              <button
                type="button"
                title={t.actHint}
                onClick={() => onSetMode('act')}
                className={`flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-all ${
                  mode === 'act'
                    ? 'bg-accent-indigo/25 text-accent-sky ring-1 ring-accent-indigo/45'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                <Zap className="h-3 w-3" />
                <span>{t.actMode}</span>
              </button>
            </div>

            {/* In-Chat Model Switcher */}
            <ModelSwitcherPopover
              mode={mode}
              profiles={profiles}
              activeProfileId={activeProfileId}
              discoveredOllama={discoveredOllama}
              t={t}
              onSelectModel={onSelectModel}
              onDiscoverOllama={onDiscoverOllama}
              onOpenSettings={onOpenSettings}
            />

            {/* Quick Auto-RAG Toggle */}
            <button
              type="button"
              title={t.ragAutoHint}
              onClick={() => onToggleAutoRag(!autoRagEnabled)}
              className={`flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                autoRagEnabled && ragStatus.indexed
                  ? 'border-accent-emerald/40 bg-accent-emerald/12 text-accent-emerald'
                  : autoRagEnabled
                    ? 'border-accent-sky/30 bg-accent-sky/10 text-accent-sky'
                    : 'border-navy-border bg-navy-950 text-ink-muted hover:text-ink-secondary'
              }`}
            >
              <Database className="h-3 w-3" />
            </button>

            <button
              type="button"
              title="@codebase / @file / @folder / @graph / @problems / @git"
              onClick={() => {
                handleChange(!value || value.endsWith(' ') ? `${value}@` : `${value} @`);
                textareaRef.current?.focus();
              }}
              className="rounded-lg p-1 text-ink-muted transition-colors hover:bg-navy-800 hover:text-ink-primary"
            >
              <AtSign className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title={t.slashCommandsHint}
              onClick={() => {
                handleChange(!value || value.endsWith(' ') ? `${value}/` : `${value} /`);
                textareaRef.current?.focus();
              }}
              className="rounded-lg p-1 text-ink-muted transition-colors hover:bg-navy-800 hover:text-ink-primary"
            >
              <Slash className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {isRunning && (
              <button
                type="button"
                onClick={onAbort}
                className="flex items-center gap-1 rounded-lg border border-accent-rose/40 bg-accent-rose/15 px-2.5 py-1 text-[11px] font-semibold text-accent-rose transition-colors hover:bg-accent-rose/25"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span>{t.stop}</span>
              </button>
            )}

            <button
              type="button"
              disabled={!value.trim()}
              onClick={() => submit(isRunning)}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-accent-sky to-accent-indigo px-3 py-1 text-[11.5px] font-semibold text-navy-950 transition-all hover:brightness-110 disabled:opacity-35"
            >
              {isRunning ? (
                <>
                  <ListPlus className="h-3.5 w-3.5" />
                  <span>{t.enqueue}</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>{t.send}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
