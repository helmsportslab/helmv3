'use client';

import type { ReactNode } from 'react';
import { useChangedWash } from './use-changed-wash';

/**
 * A cell that takes the changed-wash when `on` changes after first paint (D-100; MO-10, MO-14): a layer under it shows at
 * once, holds the reveal beat (525 ms, useChangedWash), then fades on the same beat. Opacity on a layer only
 * (`.ch-tour-wash`, styles/tournaments.css), so a wash never repaints the cell. Information, not motion: under Reduce
 * Motion it holds and fades the same, and with Animations off it holds and then goes at once. Pass a primitive that says
 * what changed (a player's id, a placement, a count), never a new object.
 */
export function TourWash({ on, as: Tag = 'span', className, children }: { on: string | number | boolean | null | undefined; as?: 'span' | 'div' | 'li'; className?: string; children: ReactNode }) {
  const washed = useChangedWash(on);
  return (
    <Tag className={'ch-tour-wash' + (className ? ` ${className}` : '')} data-changed={washed ? '' : undefined}>
      {children}
    </Tag>
  );
}
