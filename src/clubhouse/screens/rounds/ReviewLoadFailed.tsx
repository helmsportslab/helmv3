'use client';

import { EmptyState } from '../../ui/States';
import { RoundPlainHead } from './CarriedRoundHero';

/** CH-11206: the round itself didn't load. Nothing is lost; Try again asks the server again, and says it is. The page keeps its title and its way back. */
export function ReviewLoadFailed({ coach = false, fromRounds = false, fromHome = false }: { coach?: boolean; fromRounds?: boolean; fromHome?: boolean }) {
  return (
    <main className="ch-rv" aria-labelledby="ch-rv-failed-t">
      <RoundPlainHead titleId="ch-rv-failed-t" coach={coach} fromRounds={fromRounds} fromHome={fromHome} named />
      <EmptyState size="page" tone="danger" code="CH-11206" title="This round didn’t load" body="Nothing is lost; the round is still saved. Try again." />
    </main>
  );
}
