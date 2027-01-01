'use client';

import type { ChTeamStats } from '../../../data/stats-team';
import { LEDGER_PILLARS, type OpenPillar } from './ledger-pillars';
import { footnotes, noParts } from './ledger-model';
import { LedgerHero } from './LedgerHero';
import { LedgerLegs } from './LedgerLegs';
import { LedgerScoring } from './LedgerScoring';
import { LedgerStart } from './LedgerStart';
import { PillarWidget } from './PillarWidget';
import { PlayerList } from './PlayerHeat';
import { LedgerTiles } from './LedgerTiles';
import { LedgerPlayingProvider, useLedgerMotion } from './ledger-motion';
import { SectionBoundary } from '../../../ui/SectionBoundary';

/**
 * The Strokes ledger on the phone (SPEC 2): its own layout, not the desk stretched. Hero, where to start, the tiles as a carousel, the
 * five pillars as one list, Where the strokes go, how the team scores, the players as one list, and the footnote.
 */
export function LedgerPhone({ data, onPillar, covered = false }: { data: ChTeamStats; onPillar: OpenPillar; /** The page's notice carries the one Try again. */ covered?: boolean }) {
  const notes = footnotes(data);
  const { ref, playing } = useLedgerMotion<HTMLDivElement>();
  return (
    <LedgerPlayingProvider value={playing}>
    <div ref={ref} className="ch-stl ch-stl--phone" data-ch-ledger="phone">
      <SectionBoundary surface="stats.team.ledger.hero" label="Team strokes gained" code="CH-4220">
        <LedgerHero data={data} phone />
        <LedgerStart data={data} onOpen={onPillar} />
      </SectionBoundary>
      <SectionBoundary surface="stats.team.ledger.tiles" label="Mover, best round and up next" code="CH-4224">
        <LedgerTiles data={data} phone covered={covered} />
      </SectionBoundary>
      <h2 className="ch-shs-sech">Five pillars</h2>
      <SectionBoundary surface="stats.team.ledger.pillars" label="Five pillars" code="CH-4222">
        <section className="ch-stl-card ch-stl-plist" data-ch-ledger-card="" aria-label="Five pillars">
          {LEDGER_PILLARS.map((p, i) => (
            <PillarWidget key={p.id} pillar={p} data={data} weakest={p.kind.type === 'sg' && p.kind.leg === data.biggestGap} variant="row" onOpen={onPillar} order={i + 2} />
          ))}
        </section>
      </SectionBoundary>
      <SectionBoundary surface="stats.team.ledger.legs" label="Where the strokes go" code="CH-4221">
        <LedgerLegs data={data} />
      </SectionBoundary>
      <SectionBoundary surface="stats.team.ledger.scoring" label="How the team scores" code="CH-4225">
        <LedgerScoring data={data} onPillar={onPillar} phone />
      </SectionBoundary>
      <div className="ch-stl-sech">
        <h2 className="ch-shs-sech">Players</h2>
        <span className="ch-stl-key">
          {noParts(data) ? 'average, and against par' : 'tee · approach · short game · putting'}
        </span>
      </div>
      <SectionBoundary surface="stats.team.ledger.players" label="Players" code="CH-4223">
        <PlayerList data={data} />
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
