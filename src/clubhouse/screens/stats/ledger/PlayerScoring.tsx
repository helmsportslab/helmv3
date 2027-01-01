'use client';

import Link from 'next/link';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatToPar } from '../../../lib/format';
import { plural } from '../../../lib/plural';
import { LinkPending } from '../../../shell/LinkPending';
import { Avatar } from '../../../ui/Avatar';
import { NoData } from '../../../ui/NoData';
import { teamPlayerHref } from '../links';
import { LedgerSpark } from './LedgerParts';
import { scoringRows } from './ledger-model';
import { arrowRows } from './arrow-rows';

/**
 * The players by their scoring, lowest average first: what the page shows in the strokes gained table's place while no round on it has
 * strokes gained. A row opens that player's stats, as the table's does. The phone keeps the name, the average and what it is against par.
 */
export function PlayerScoring({ data, phone = false }: { data: ChTeamStats; phone?: boolean }) {
  const rows = scoringRows(data);
  return (
    <section className={'ch-stl-card ch-stl-plist ch-stl-pscore' + (phone ? '' : ' is-desk')} data-ch-ledger-card="" aria-label={phone ? 'Players' : undefined} aria-labelledby={phone ? undefined : 'ch-stl-pscore-t'}>
      {!phone && (
        <div className="ch-stl-pscore__head">
          <h2 id="ch-stl-pscore-t" className="ch-stl-title">
            Every player’s scoring
          </h2>
          <p className="ch-stl-sub">Average a round, lowest first</p>
        </div>
      )}
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <Link
              data-ctl="CTL-P004-048"
              href={teamPlayerHref(r.id, data.filter)}
              className="ch-stl-plist__row"
              data-ch-ledger-player=""
              onKeyDown={arrowRows}
              aria-label={`${r.name}: ${r.avg == null ? 'no average yet' : `averages ${formatFixed(r.avg)}`}${r.toPar == null ? '' : `, ${formatToPar(r.toPar, 1)} a round against par`}, ${plural(r.rounds, 'round')}${r.last ? `, last round ${r.last}` : ''}. Open their stats`}
            >
              <Avatar name={r.name} id={r.id} size="sm" />
              <span className="ch-stl-plist__id" aria-hidden="true">
                <b>{r.name}</b>
                <span>{plural(r.rounds, 'round')}</span>
              </span>
              {!phone && (
                <span className="ch-stl-pscore__last" aria-hidden="true">
                  {r.last && (
                    <>
                      <span>Last round</span>
                      <b className="ch-num">{r.last}</b>
                    </>
                  )}
                </span>
              )}
              {!phone && <LedgerSpark values={r.weeks} token="var(--ch-chart-line)" invert width={96} height={28} />}
              <span className="ch-stl-pscore__par ch-num" aria-hidden="true">
                {r.toPar == null ? '' : formatToPar(r.toPar, 1)}
              </span>
              <span className="ch-stl-plist__v ch-num" data-ch-ledger-avg="" aria-hidden="true">
                {r.avg == null ? <NoData /> : formatFixed(r.avg)}
              </span>
              <LinkPending />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
