import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Cpu, RefreshCw, Settings2, Sparkles } from 'lucide-react';
import type { AgentMode, OllamaModelSummary, ProviderProfile } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

interface ModelSwitcherPopoverProps {
  mode: AgentMode;
  profiles: ProviderProfile[];
  activeProfileId: string;
  discoveredOllama: { baseUrl: string; models: OllamaModelSummary[]; error?: string } | null;
  t: Translations;
  onSelectModel: (profileId: string, modelOverride?: string, contextWindowOverride?: number) => void;
  onDiscoverOllama: (baseUrl: string) => void;
  onOpenSettings: () => void;
}

export const ModelSwitcherPopover: React.FC<ModelSwitcherPopoverProps> = ({
  mode,
  profiles,
  activeProfileId,
  discoveredOllama,
  t,
  onSelectModel,
  onDiscoverOllama,
  onOpenSettings,
}) => {
  const [open, setOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const ollamaProfile = profiles.find((p) => p.kind === 'ollama');

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleScanOllama = () => {
    if (!ollamaProfile) return;
    setScanning(true);
    onDiscoverOllama(ollamaProfile.baseUrl);
    setTimeout(() => setScanning(false), 1600);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        title={t.switchModel}
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next && ollamaProfile && !discoveredOllama) {
            handleScanOllama();
          }
        }}
        className={`flex max-w-[195px] items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-all ${
          open
            ? 'border-accent-sky/60 bg-navy-800 text-ink-primary shadow-glow'
            : 'border-navy-border bg-navy-900/90 text-ink-secondary hover:border-navy-borderStrong hover:bg-navy-800 hover:text-ink-primary'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            activeProfile?.kind === 'ollama' ? 'bg-accent-emerald' : 'bg-accent-sky'
          }`}
        />
        <span className="ltr-block truncate font-mono text-[11px] font-medium">
          {activeProfile ? activeProfile.model : 'Select model'}
        </span>
        {activeProfile && (
          <span className="ltr-block hidden shrink-0 font-mono text-[9.5px] text-ink-muted sm:inline">
            {Math.round(activeProfile.contextWindow / 1024)}k
          </span>
        )}
        <ChevronDown
          className={`h-3 w-3 shrink-0 text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="animate-fade-up absolute bottom-full start-0 z-50 mb-2 w-72 overflow-hidden rounded-xl border border-navy-borderStrong bg-navy-900/95 shadow-popover backdrop-blur-md">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-navy-border bg-navy-950/60 px-3 py-2">
            <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-primary">
              <Cpu className="h-3.5 w-3.5 text-accent-sky" />
              <span>{t.modelSwitcherTitle}</span>
            </div>
            <span className="rounded-md bg-navy-800 px-1.5 py-0.5 text-[10px] font-medium text-accent-sky">
              {t.activeForMode}: {mode === 'plan' ? t.planMode : t.actMode}
            </span>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto p-2">
            {/* Configured Profiles */}
            <div className="space-y-1">
              <div className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                {t.profilesSection}
              </div>
              {profiles.map((p) => {
                const isSelected = p.id === activeProfile?.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectModel(p.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-start transition-colors ${
                      isSelected
                        ? 'bg-accent-sky/15 text-ink-primary ring-1 ring-accent-sky/35'
                        : 'text-ink-secondary hover:bg-navy-800 hover:text-ink-primary'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            p.kind === 'ollama' ? 'bg-accent-emerald' : 'bg-accent-sky'
                          }`}
                        />
                        <span className="truncate text-[11.5px] font-medium">{p.name}</span>
                      </div>
                      <div className="ltr-block mt-0.5 truncate font-mono text-[10.5px] text-ink-muted">
                        {p.model} · {Math.round(p.contextWindow / 1024)}k
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="rounded bg-navy-950/70 px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted">
                        {p.kind === 'ollama' ? 'Ollama' : 'API'}
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-accent-sky" />}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Quick Local Ollama Model Picker */}
            {ollamaProfile && (
              <div className="space-y-1 border-t border-navy-border pt-2">
                <div className="flex items-center justify-between px-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    {t.quickOllamaModels}
                  </span>
                  <button
                    type="button"
                    onClick={handleScanOllama}
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-accent-emerald hover:bg-accent-emerald/10"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${scanning ? 'animate-spin' : ''}`} />
                    <span>{t.scanOllama}</span>
                  </button>
                </div>

                {discoveredOllama?.error && (
                  <div className="ltr-block rounded-md bg-accent-rose/10 px-2 py-1 text-[10.5px] text-accent-rose">
                    {discoveredOllama.error}
                  </div>
                )}

                {discoveredOllama?.models.length ? (
                  <div className="flex flex-wrap gap-1 px-1">
                    {discoveredOllama.models.map((m) => {
                      const activeNow =
                        activeProfile?.id === ollamaProfile.id && activeProfile.model === m.name;
                      return (
                        <button
                          key={m.name}
                          type="button"
                          onClick={() => {
                            onSelectModel(ollamaProfile.id, m.name, m.contextWindow);
                            setOpen(false);
                          }}
                          className={`ltr-block flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10.5px] transition-colors ${
                            activeNow
                              ? 'border-accent-emerald/60 bg-accent-emerald/15 text-accent-emerald'
                              : 'border-navy-border bg-navy-950/60 text-ink-secondary hover:border-navy-borderStrong hover:bg-navy-800 hover:text-ink-primary'
                          }`}
                        >
                          <Sparkles className="h-2.5 w-2.5 opacity-70" />
                          <span>{m.name}</span>
                          {m.contextWindow && (
                            <span className="text-[9.5px] opacity-65">
                              {Math.round(m.contextWindow / 1024)}k
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Footer link to Settings */}
          <div className="border-t border-navy-border bg-navy-950/50 p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-navy-800 hover:text-ink-primary"
            >
              <Settings2 className="h-3.5 w-3.5 text-accent-sky" />
              <span>{t.manageProfiles}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
