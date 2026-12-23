'use client';

import { BOOK_IN_EMAIL } from '@/lib/crm/booking-link';
import { DEMO_IN_EMAIL } from '@/lib/crm/demo-link';
import type { MergeToken } from '@/lib/crm/merge-tags';
import { Button } from '@/components/ui/button';
import { DETAILS } from './template-words';

const LINKS = [{ label: 'Live demo', url: DEMO_IN_EMAIL }, { label: 'Booking page', url: BOOK_IN_EMAIL }];

/** Puts a coach's own detail in the message, or one of our links: each person gets theirs. */
export function DetailKeys({ used, onInsert }: { used: readonly MergeToken[]; onInsert: (text: string) => void }) {
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Insert a link">
        <p className="crm-label" aria-hidden>Insert a link</p>
        <div className="flex flex-wrap gap-1.5">
          {LINKS.map(({ label, url }) => <Button key={label} type="button" variant="ghost" onClick={() => onInsert(url)} className="crm-chip">{label}</Button>)}
        </div>
      </div>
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
    </div>
  );
}
