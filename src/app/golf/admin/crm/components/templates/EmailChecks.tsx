'use client';

/** The rules an outreach email has to follow, and what makes a filter call it spam. Checked again on every keystroke. */
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { lintTemplate, type ComplianceLevel } from '@/lib/crm/spam-compliance';
import { cn } from '@/lib/utils';

const LEVEL: Record<ComplianceLevel, string> = { pass: 'Fine', warn: 'Look at this', fail: 'Fix this' };

export function EmailChecks({ subject, body, format }: { subject: string; body: string; format: 'plain' | 'html' | 'text' }) {
  const [all, setAll] = useState(false);
  const { checks, score } = useMemo(() => lintTemplate({ subject, body, format }), [subject, body, format]);
  const problems = checks.filter((c) => c.level !== 'pass');
  const shown = all ? checks : problems;
  return (
    <section aria-label="Spam check">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="crm-label mb-0">Spam check</h3>
        <p className="text-[13px] leading-[18px] text-text-tertiary tabular-nums">{checks.length - problems.length} of {checks.length} fine, score {score}</p>
      </div>
      {shown.length > 0 ? (
        <ul className="mt-1 divide-y divide-border-subtle">
          {shown.map((c) => (
            <li key={c.id} className="flex gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-5 text-text-primary">{c.label}</span>
                <span className="block text-[13px] leading-[18px] text-text-secondary">{c.detail}</span>
              </span>
              <span className={cn('crm-row-when', c.level !== 'pass' && 'crm-late')}>{LEVEL[c.level]}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[15px] leading-[22px] text-text-secondary">Nothing here should send it to spam.</p>
      )}
      <Button type="button" variant="ghost" onClick={() => setAll((v) => !v)} className="crm-more mt-1">{all ? 'Show only what to fix' : `Show all ${checks.length} checks`}</Button>
    </section>
  );
}
