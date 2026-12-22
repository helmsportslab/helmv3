'use client';

import { useMemo, type ReactNode } from 'react';
import { composeEmail, isHtmlBody, type Words } from '@/lib/crm/compose-email';
import { MERGE_TOKENS, type MergeToken, type Recipient } from '@/lib/crm/merge-tags';
import { SAMPLE_COACH } from '@/lib/crm/sample-coach';
import { useEmailKit } from '../email/email-kit';

const KNOWN = new Set<string>(MERGE_TOKENS);

/** Marks a detail this person doesn't have. It goes out as a blank, which is easy to read past. */
function withGaps(text: string): ReactNode {
  return text.split(/(\{[a-z_]+\})/g).map((part, i) => {
    const token = part.startsWith('{') ? part.slice(1, -1) : null;
    return token && KNOWN.has(token as MergeToken) ? <mark key={i} className="crm-gap">no {token.replace(/_/g, ' ')}</mark> : part;
  });
}

/** The email as this person would read it, built the way it is sent. */
export function EmailPreview({ words, to = SAMPLE_COACH }: { words: Words; to?: Recipient }) {
  const { settings } = useEmailKit();
  const { subject, text, html } = useMemo(
    () => composeEmail(words, to, { postalAddress: settings.postalAddress, keepMissing: true }),
    [words, to, settings.postalAddress],
  );
  const drawn = html !== null && isHtmlBody(words) && words.body.trim() !== '';
  return (
    <div className={drawn ? 'crm-letter crm-letter--drawn' : 'crm-letter'}>
      <p className="crm-card__title wrap-anywhere">{subject ? withGaps(subject) : <span className="text-text-tertiary">No subject yet</span>}</p>
      <p className="mb-3 crm-card__note wrap-anywhere">{to.email ? `To ${to.name}, ${to.email}` : 'To everyone, in BCC'}</p>
      {!words.body.trim() ? (
        <p className="crm-text text-text-tertiary!">Nothing written yet</p>
      ) : drawn ? (
        // No scripts and no access to this page: the template's HTML only draws.
        <iframe title="The email" sandbox="" srcDoc={html} className="h-[min(60vh,640px)] w-full rounded-fw-md border border-border-subtle bg-surface" />
      ) : (
        <div className="whitespace-pre-wrap crm-text wrap-anywhere">{withGaps(text)}</div>
      )}
    </div>
  );
}
