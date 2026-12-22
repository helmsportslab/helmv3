'use client';

import type { MergeToken } from '@/lib/crm/merge-tags';
import { Button } from '@/components/ui/button';
import { DETAILS } from './template-words';

/** Puts a coach's own detail in the message: each person gets theirs. */
export function DetailKeys({ used, onInsert }: { used: readonly MergeToken[]; onInsert: (text: string) => void }) {
  return (
    <div role="group" aria-label="Insert a coach’s own detail">
      <p className="crm-label" aria-hidden>Insert a coach’s own detail</p>
      <div className="flex flex-wrap gap-1.5">
        {DETAILS.map(({ token, label }) => (
          <Button key={token} type="button" variant="ghost" onClick={() => onInsert(`{${token}}`)} title={used.includes(token) ? 'Already in the email' : undefined} className="crm-chip" data-on={used.includes(token) ? '' : undefined}>
            {label}
          </Button>
        ))}
      </div>
      <p className="mt-2 crm-card__note">For coaches who don’t have one, add your own words after a line: {'{conference|your conference}'}.</p>
    </div>
  );
}
