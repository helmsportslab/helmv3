'use client';

import { useMemo } from 'react';
import { mergeTags, type Recipient } from '@/lib/crm/merge-tags';
import type { TemplateFormat } from '@/app/golf/actions/crm-templates';
import { SAMPLE_COACH } from './template-words';

/** The email as this person would read it. */
export function EmailPreview({ subject, body, format, to = SAMPLE_COACH, fill = true }: {
  subject: string;
  body: string;
  format: TemplateFormat;
  to?: Recipient;
  /** False when nothing fills the details in: an email opened in Gmail. */
  fill?: boolean;
}) {
  const filled = useMemo(() => (fill ? { subject: mergeTags(subject, to), body: mergeTags(body, to) } : { subject, body }), [subject, body, to, fill]);
  const lastName = (to.name ?? '').trim().split(/\s+/).slice(-1)[0];
  return (
    <div className="crm-letter">
      <p className="text-[17px] font-semibold leading-6 text-text-primary wrap-anywhere">{filled.subject || <span className="text-text-tertiary">No subject yet</span>}</p>
      <p className="mb-3 text-[13px] leading-[18px] text-text-tertiary wrap-anywhere">To {to.name}, {to.email}</p>
      {format === 'html' && filled.body.trim() ? (
        // No scripts and no access to this page: the template's HTML only draws.
        <iframe title="The email" sandbox="" srcDoc={filled.body} className="h-[min(60vh,640px)] w-full rounded-lg bg-surface" />
      ) : (
        <div className="whitespace-pre-wrap text-[15px] leading-[22px] text-text-primary wrap-anywhere">
          {format === 'plain' && <p className="mb-3">Coach {lastName},</p>}
          {filled.body.trim() ? filled.body : <span className="text-text-tertiary">Nothing written yet</span>}
          {format === 'plain' && (
            <p className="mt-4 text-text-secondary">{'Best,\nLeah Potter & Nick Rini\nCo-Founders, Helm Sports Labs'}</p>
          )}
        </div>
      )}
    </div>
  );
}
