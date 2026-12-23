'use client';

import { useAskCount } from '../../../../lib/hero-count';

/** A whole number, with or without a percent sign; anything else (a decimal, words) never counts. */
const COUNTED = /^(\d+)(%?)$/;

/** A count that runs up on its first view (RD-010). Assistive tech reads the final figure from the start. */
export function AskCount({ text, screen }: { text: string; screen: 'ask-line' | 'ask-sheet' }) {
  const parts = COUNTED.exec(text);
  const frame = useAskCount(parts ? Number(parts[1]) : null, screen);
  if (frame === null) return <>{text}</>;
  return (
    <>
      <span aria-hidden="true">
        {frame}
        {parts?.[2]}
      </span>
      <span className="ch-sr-only">{text}</span>
    </>
  );
}
