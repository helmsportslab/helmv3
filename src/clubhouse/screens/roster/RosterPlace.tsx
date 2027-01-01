import type { ReactNode } from 'react';

/**
 * A player's coin with their place on it, in the order the coach's list is sorted by (`rosterPlaces`): the leader's is solid
 * brass, everyone else's a brass ring. Coach only: a player is never shown a place. The words are for a screen reader.
 */
export function PlacedCoin({ place, by, children }: { place?: number; by: string; children: ReactNode }) {
  return (
    <span className="ch-rs-placed">
      {children}
      {place != null && (
        <span className="ch-rs-place ch-num" data-lead={place === 1 ? '' : undefined} title={`Number ${place} by ${by}`} aria-hidden="true">
          {place}
        </span>
      )}
    </span>
  );
}

/** What a place is by, in words. */
export const placeBy = (sort: string): string => (sort === 'sg' ? 'strokes gained' : 'scoring average');
