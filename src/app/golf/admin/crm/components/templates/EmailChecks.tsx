'use client';

/** What to look at before an email goes, and the fix where there is one. Checked again on every keystroke. */
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Words } from '@/lib/crm/compose-email';
import { lintTemplate, type Audience, type ComplianceLevel, type Fix } from '@/lib/crm/spam-compliance';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';

const LEVEL: Record<ComplianceLevel, string> = { pass: 'Fine', warn: 'Look at this', fail: 'Fix this' };

/** How many things have to change before it can go. */
export const countToFix = (words: Words, { conversation, postalAddress }: { conversation?: boolean; postalAddress: string }): number =>
  lintTemplate({ ...words, conversation, postalAddress }).checks.filter((c) => c.level === 'fail').length;

/** "2 to fix, 1 to look at". */
const tally = (fix: number, look: number) => [fix > 0 && `${fix} to fix`, look > 0 && `${look} to look at`].filter(Boolean).join(', ');

export function EmailChecks({ words, conversation, audience, onFix, brief }: {
  words: Words;
  /** For someone you're already talking to. */
  conversation?: boolean;
  /** Everyone it could go to. Left out for an email to one person, whose details are in front of you. */
  audience?: Audience;
  /** Puts a fix in the email. Without it, the checks only say what is wrong. */
  onFix?: (fix: Fix) => void;
  /** Only what needs a look, and nothing at all when it's fine. */
  brief?: boolean;
}) {
  const { settings: { postalAddress } } = useEmailKit();
  const [all, setAll] = useState(false);
  const { subject, body, format } = words;
  const { checks } = useMemo(
    () => lintTemplate({ subject, body, format, conversation, postalAddress, audience }),
    [subject, body, format, conversation, postalAddress, audience],
  );
  const fails = checks.filter((c) => c.level === 'fail');
  const problems = [...fails, ...checks.filter((c) => c.level === 'warn')];
  if (brief && problems.length === 0) return null;
  const shown = all ? [...problems, ...checks.filter((c) => c.level === 'pass')] : problems;
  return (
    <section aria-label="Before it goes">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="crm-label mb-0">Before it goes</h3>
        {problems.length > 0 && <p className="crm-card__note tabular-nums">{tally(fails.length, problems.length - fails.length)}</p>}
      </div>
      {shown.length > 0 ? (
        <ul className="mt-1 divide-y divide-border-subtle">
          {shown.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-2.5">
              <span className="min-w-0 flex-1 basis-56">
                <span className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 crm-strong">{c.label}</span>
                  <span className={cn('crm-row-when', c.level === 'fail' && 'crm-late')}>{LEVEL[c.level]}</span>
                </span>
                <span className="block crm-card__note wrap-anywhere">{c.detail}</span>
              </span>
              {c.fix && onFix && <Button type="button" variant="ghost" onClick={() => onFix(c.fix!)} className={cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 px-3')}>{c.fix.label}</Button>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 crm-sub">Nothing here needs a look.</p>
      )}
      {!brief && <Button type="button" variant="ghost" onClick={() => setAll((v) => !v)} className="crm-more mt-1">{all ? 'Show only what to fix' : `Show all ${checks.length} checks`}</Button>}
    </section>
  );
}
