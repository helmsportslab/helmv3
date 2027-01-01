'use client';

import type { ChTeamStats } from '../../../data/stats-team';
import { LEDGER_PILLARS, type OpenPillar } from './ledger-pillars';
import { footnotes } from './ledger-model';
import { LedgerHero } from './LedgerHero';
import { LedgerLegs } from './LedgerLegs';
import { LedgerScoring } from './LedgerScoring';
import { PartsToCome, partsBlank, PillarWidget } from './PillarWidget';
import { PlayerHeat } from './PlayerHeat';
import { LedgerTiles } from './LedgerTiles';
import { LedgerPlayingProvider, useLedgerMotion } from './ledger-motion';
import { SectionBoundary } from '../../../ui/SectionBoundary';

/**
 * The Strokes ledger on a desk (SPEC 1): a 12-column grid. Hero (8) beside Where the strokes go (4); the five pillars in a row;
 * the heat table (9) beside the tiles (3); how the team scores, in three; the footnote when something is estimated or a read is partial. What the page keeps
 * under it (Team putting, then Season bests: OPEN-DECISIONS 5) is the page's `extra`, drawn after this. How many cards sit in a row follows the page's own width (stats-ledger.css).
 */
export function LedgerDesk({ data, onPillar, covered = false }: { data: ChTeamStats; onPillar: OpenPillar; /** The page's notice carries the one Try again. */ covered?: boolean }) {
  const notes = footnotes(data);
  const { ref, playing } = useLedgerMotion<HTMLDivElement>();
  return (
    <LedgerPlayingProvider value={playing}>
    <div ref={ref} className="ch-stl ch-stl--desk" data-ch-ledger="desk">
      <div className="ch-stl-row1">
        <SectionBoundary surface="stats.team.ledger.hero" label="Team strokes gained" code="CH-4220">
          <LedgerHero data={data} />
        </SectionBoundary>
        <SectionBoundary surface="stats.team.ledger.legs" label="Where the strokes go" code="CH-4221">
          <LedgerLegs data={data} onOpen={onPillar} />
        </SectionBoundary>
      </div>
      <SectionBoundary surface="stats.team.ledger.pillars" label="Five pillars" code="CH-4222">
        <div className="ch-stl-pillars">
          {partsBlank(data) && <PartsToCome />}
          {LEDGER_PILLARS.filter((p) => p.kind.type === 'score' || !partsBlank(data)).map((p, i) => (
            <PillarWidget key={p.id} pillar={p} data={data} weakest={p.kind.type === 'sg' && p.kind.leg === data.biggestGap} variant="card" onOpen={onPillar} order={i + 2} />
          ))}
        </div>
      </SectionBoundary>
      <div className="ch-stl-row3">
        <SectionBoundary surface="stats.team.ledger.players" label="Every player" code="CH-4223">
          <PlayerHeat data={data} />
        </SectionBoundary>
        <SectionBoundary surface="stats.team.ledger.tiles" label="Mover, best round and up next" code="CH-4224">
          <LedgerTiles data={data} covered={covered} />
        </SectionBoundary>
      </div>
      <SectionBoundary surface="stats.team.ledger.scoring" label="How the team scores" code="CH-4225">
        <LedgerScoring data={data} onPillar={onPillar} />
      </SectionBoundary>
      {notes.length > 0 && (
        <p className="ch-stl-foot" role="note">
          {notes.join(' ')}
        </p>
      )}
    </div>
    </LedgerPlayingProvider>
  );
}
