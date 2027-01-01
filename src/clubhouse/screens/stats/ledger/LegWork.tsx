import Link from 'next/link';
import { Users } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatSigned } from '../../../lib/format';
import { LinkPending } from '../../../shell/LinkPending';
import { Avatar } from '../../../ui/Avatar';
import { legDetailHref } from '../links';
import { LEGS_LIST } from '../legs';
import { LEDGER_LEG_PILLARS } from './ledger-pillars';
import { losingMost, noParts, sgTone } from './ledger-model';
import { CardHead, LedgerDot } from './LedgerParts';

/**
 * Who to work with, in the team game's detail: each part's own figure and the three players losing most in it, each opening that part
 * of their game. The part picked in the card above wears the brass ring, or with none picked the one that costs most. Nothing is drawn while no part has strokes gained.
 */
export function LegWork({ data, leg }: { data: ChTeamStats; /** The part picked, by its name in `LEGS`. */ leg: string | null }) {
  if (noParts(data)) return null;
  const on = leg ?? (data.biggestGap == null ? null : LEGS_LIST[data.biggestGap]);
  return (
    <section className="ch-stl-card ch-stl-work" aria-labelledby="ch-stl-work-t">
      <CardHead icon={Users} id="ch-stl-work-t" title="Who to work with" sub="The players losing most in each part, strokes a round vs the Tour" />
      <div className="ch-stl-work__parts">
        {LEDGER_LEG_PILLARS.map((p) => {
          const team = data.legTotals[p.kind.leg] ?? null;
          const players = losingMost(data.grid, p.kind.leg);
          const name = LEGS_LIST[p.kind.leg]!;
          return (
            <div key={p.id} className={'ch-stl-work__part' + (on === name ? ' is-on' : '')} data-ch-legwork={p.id}>
              <h3>
                <LedgerDot token={p.token} />
                {p.name}
                <span className={`ch-num is-${sgTone(team)}`}>{formatSigned(team)}</span>
              </h3>
              {players.length === 0 ? (
                <p className="ch-stl-sub">{data.grid.every((r) => r.legs[p.kind.leg] == null) ? 'No player is measured here yet.' : 'No one loses strokes here.'}</p>
              ) : (
                <ul>
                  {players.map((r) => (
                    <li key={r.id}>
                      <Link data-ctl="CTL-P004-049" href={legDetailHref(r.id, data.filter, name)} className="ch-stl-mrow" aria-label={`${r.name}: ${formatSigned(r.value)} a round, ${p.name.toLowerCase()}. Open their ${p.name.toLowerCase()} detail`}>
                        <Avatar name={r.name} id={r.id} size="sm" />
                        <span className="ch-stl-mrow__who" aria-hidden="true">
                          <b>{r.name}</b>
                        </span>
                        <span className="ch-stl-mrow__v ch-num is-loss" aria-hidden="true">
                          {formatSigned(r.value)}
                        </span>
                        <LinkPending />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
