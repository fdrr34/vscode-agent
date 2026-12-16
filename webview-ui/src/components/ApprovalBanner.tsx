import React, { useState } from 'react';
import { Check, CheckCheck, FileDiff, ShieldAlert, X } from 'lucide-react';
import type { FileDiffSummary, PendingApprovalRequest } from '../../../src/shared/protocol';
import type { Translations } from '../i18n/translations';

export const ApprovalBanner: React.FC<{
  request: PendingApprovalRequest; t: Translations;
  onResolve: (approved: boolean, rememberCategory?: boolean, feedbackNote?: string) => void;
  onPreviewDiff: (diff: FileDiffSummary) => void;
}> = ({ request, t, onResolve, onPreviewDiff }) => {
  const [feedback, setFeedback] = useState('');
  return (
    <div className="animate-fade-up mx-3 mb-2 rounded-xl border border-accent-amber/45 bg-navy-900 p-3 shadow-popover">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-accent-amber"><ShieldAlert className="h-4 w-4" /><span>{t.approvalRequired}</span></div>
        {request.diffPreview && (
          <button type="button" onClick={() => onPreviewDiff(request.diffPreview!)} className="flex items-center gap-1 rounded-lg border border-navy-borderStrong bg-navy-800 px-2 py-0.5 text-[11px] text-ink-primary hover:border-accent-sky/50">
            <FileDiff className="h-3.5 w-3.5 text-accent-sky" /><span>{t.previewDiff}</span>
          </button>
        )}
      </div>
      <div className="ltr-block mb-2 rounded-lg border border-navy-border bg-navy-950 px-2.5 py-1.5 font-mono text-[11.5px] text-ink-primary">{request.summary}</div>
      <input type="text" dir="auto" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder={t.denyFeedbackPlaceholder} className="mb-2.5 w-full rounded-lg border border-navy-borderStrong bg-navy-950/90 px-2.5 py-1.5 text-[11.5px] text-ink-primary placeholder:text-ink-muted focus:border-accent-sky focus:outline-none" />
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => onResolve(true, false)} className="flex items-center gap-1 rounded-lg bg-gradient-to-r from-accent-emerald to-accent-sky px-3 py-1 text-[11.5px] font-semibold text-navy-950 hover:brightness-110"><Check className="h-3.5 w-3.5" /><span>{t.approve}</span></button>
        <button type="button" onClick={() => onResolve(true, true)} className="flex items-center gap-1 rounded-lg border border-navy-borderStrong bg-navy-800 px-2.5 py-1 text-[11.5px] text-ink-primary hover:bg-navy-750"><CheckCheck className="h-3.5 w-3.5 text-accent-sky" /><span>{t.approveRemember}</span></button>
        <button type="button" onClick={() => onResolve(false, false, feedback.trim() || undefined)} className="ms-auto flex items-center gap-1 rounded-lg border border-accent-rose/45 bg-accent-rose/15 px-2.5 py-1 text-[11.5px] text-accent-rose hover:bg-accent-rose/25"><X className="h-3.5 w-3.5" /><span>{t.deny}</span></button>
      </div>
    </div>
  );
};
