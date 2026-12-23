'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { proofDate, siteOf, typeWords, WORD_LABEL, type FoundWord, type Proof } from '@/lib/crm/competitors';
import { StatusWord } from '../coaches/StatusWord';

/** Green is settled, gold is good proof, a ring is a guess, grey is over. */
export const WORD_DOT: Record<FoundWord, string> = {
  confirmed: 'bg-accent-650',
  likely: 'bg-fw-warning',
  unsure: 'border-2 border-text-tertiary bg-transparent',
  past: 'bg-border-strong',
};

export function UseWordMark({ word, className }: { word: FoundWord; className?: string }) {
  return <StatusWord dot={WORD_DOT[word]} className={className}>{WORD_LABEL[word]}</StatusWord>;
}

/** Product names, each with the dot for how sure it is. The word is there for a screen reader. */
export function UseNames({ uses, max = uses.length }: { uses: ReadonlyArray<{ word: FoundWord; product: { id: string; shortName: string } }>; max?: number }) {
  const rest = uses.length - max;
  return (
    <span className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
      {uses.slice(0, max).map(({ word, product }) => (
        <span key={product.id} className="inline-flex min-w-0 items-center gap-2 text-sm leading-5 text-text-primary">
          <span aria-hidden className={`size-2 shrink-0 rounded-full ${WORD_DOT[word]}`} />
          {product.shortName}
          <span className="sr-only">, {WORD_LABEL[word].toLowerCase()}</span>
        </span>
      ))}
      {rest > 0 && <span className="text-sm leading-5 text-text-tertiary">and {rest} more</span>}
    </span>
  );
}

/** One proof: when, what kind of page, what it says, and the page. All of it came from the open web, so it is only ever text. */
export function ProofItem({ proof }: { proof: Proof }) {
  const site = siteOf(proof.url);
  const type = typeWords(proof.type);
  return (
    <li className="crm-proof">
      <p className="flex flex-wrap gap-x-3 crm-card__note">
        <strong className="font-semibold text-text-primary">{proofDate(proof.on, proof.exact)}</strong>
        {type && <span>{type}</span>}
        {!proof.pageOpened && <span>Page not opened</span>}
        {!proof.inLatest && <span>Not in the latest research</span>}
      </p>
      <p className="mt-1 wrap-anywhere text-sm leading-5 text-text-secondary">{proof.summary}</p>
      {site
        ? <a href={site.href} target="_blank" rel="noopener noreferrer" className="crm-proof__site">{site.name}<span className="sr-only"> (opens in a new tab)</span></a>
        : <span className="crm-card__note">No link to the page</span>}
    </li>
  );
}

const FIRST = 3;

/** Newest first, the first three until the rest are asked for. */
export function ProofList({ proofs }: { proofs: readonly Proof[] }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul>{(all ? proofs : proofs.slice(0, FIRST)).map((proof) => <ProofItem key={proof.id} proof={proof} />)}</ul>
      {proofs.length > FIRST && (
        <Button variant="ghost" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-proof__more">
          {all ? 'Show fewer' : `Show all ${proofs.length}`}
        </Button>
      )}
    </>
  );
}
