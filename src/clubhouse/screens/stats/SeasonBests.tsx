import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bird, ChartColumnIncreasing, Medal, Ruler, TrendingUp } from 'lucide-react';
import { isFiltered, type ChFilter } from '../../data/stats-filter';
import type { ChTeamStats } from '../../data/stats-team';
import { LinkPending } from '../../shell/LinkPending';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { EmptyState } from '../../ui/States';
import { teamPlayerHref } from './links';
import { RetryNotice } from './StatsTeamIslands';

/** The season's bests, a best to a line: the desktop page draws it under the cards, the phone inside Team scoring's detail. */
export function SeasonBests({ bests, filter, longestError, covered, plaques = false }: { bests: ChTeamStats['bests']; filter: ChFilter; longestError: boolean; covered: boolean; /** The ledger's desk: each best a plaque with its icon, side by side. */ plaques?: boolean }) {
  const filtered = isFiltered(filter);
  return (
    <section className="ch-st-card">
      <div className="ch-st-card__head">
        <div>
          <h2>Season bests</h2>
          {/* CH-4317: the bests are the whole season's; they do not follow the filter. */}
          <span data-ch-code={filtered ? 'CH-4317' : undefined}>{filtered ? 'Counted rounds since August · the filter does not apply here' : 'Counted rounds since August'}</span>
        </div>
      </div>
      {bests.length === 0 && !longestError ? (
        <EmptyState code="CH-4307" compact kind="first-run" title="No season bests yet." body="Low round, most birdies and the rest appear once rounds are posted." />
      ) : (
        <Rows plaques={plaques}>
        {bests.map((b) => (
          <div key={b.label} className="ch-best__r">
            {plaques && (
              <span className="ch-stl-seat" aria-hidden="true">
                <Icon icon={BEST_ICON[b.label] ?? Medal} size={16} />
              </span>
            )}
            <span className="ch-best__k">{b.label}</span>
            <Link data-ctl="CTL-P004-017" href={teamPlayerHref(b.playerId, filter)} className="ch-who" style={{ textDecoration: 'none', color: 'inherit' }}>
              <Avatar name={b.name} id={b.playerId} size={26} />
              <span>
                <b>{b.name}</b>
                <span className="ch-who__m">{b.meta}</span>
              </span>
              <LinkPending />
            </Link>
            <span className={'ch-num ch-best__v' + (b.under ? ' is-under' : '')}>{b.value}</span>
          </div>
        ))}
        </Rows>
      )}
      {/* A best that could not be read is said so, not left out: the line would read as "nobody holed a long putt" (CH-4211). */}
      {longestError && <RetryNotice code="CH-4211" title="The longest putt didn’t load" body="The other bests are right. Try again." covered={covered} />}
    </section>
  );
}

const BEST_ICON: Record<string, typeof Medal> = { 'Low round': Medal, 'Most birdies': Bird, 'Best SG round': ChartColumnIncreasing, 'Longest putt made': Ruler, 'Most improved': TrendingUp };

function Rows({ plaques, children }: { plaques: boolean; children: ReactNode }) {
  return plaques ? <div className="ch-stl-plaques">{children}</div> : <>{children}</>;
}
