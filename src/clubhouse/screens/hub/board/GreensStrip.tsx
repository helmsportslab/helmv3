'use client';

/**
 * The greens strip (RD-003): one segment per hole played. A hit green is filled (--ch-hn-accent), a miss is an empty
 * track (--ch-hn-fill), and a hole with no GIR recorded is a hairline outline. Drawn, never read aloud segment by segment:
 * the slip says "14 of 18 greens" in words and the strip is decoration for it. Each segment carries its hole so the board's
 * arrival fills them in order (arrival.ts, 260 + 20 x h ms).
 */
import type { ChGreensStrip } from '../../../data/hub-rounds-shape';

export function GreensStrip({ strip, className }: { strip: ChGreensStrip; className?: string }) {
  return (
    <span className={'ch-sl-strip' + (className ? ` ${className}` : '')} aria-hidden="true" data-holes={strip.length}>
      {strip.map((g, h) => (
        <i key={h} className={g === true ? 'is-hit' : g === false ? 'is-miss' : 'is-none'} data-slips-hole={g === true ? h : undefined} />
      ))}
    </span>
  );
}
