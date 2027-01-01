import type { ReactNode } from 'react';
import '../../styles/brass.css';

/**
 * A row's icon in the shared brass seat (ui/Brass.tsx), for the two things BrassSeat doesn't draw: a golf glyph, and a seat at
 * rest. `lit` is the brass seat, for what waits; `rest` a quiet rim, for what is clear or only names a row; `outline` the empty card's.
 */
export function Seat({ tone = 'rest', children }: { tone?: 'lit' | 'rest' | 'outline'; children: ReactNode }) {
  return (
    <span className={'ch-br-seat ch-br-seat--wash ch-br-seat--md ch-h-seat is-' + tone} aria-hidden="true">
      {children}
    </span>
  );
}
