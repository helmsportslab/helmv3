'use client';

import type { ChTeamStats } from '../../../data/stats-team';
import { formatSigned } from '../../../lib/format';
import { sgScale } from '../../../lib/sg';
import { LEDGER_LEG_PILLARS } from './ledger-pillars';
import type { OpenPillar } from './ledger-pillars';
import { noParts, sgTone, tourLine } from './ledger-model';
import { LedgerDot } from './LedgerParts';
import { LedgerStart, RoundsWithShots } from './LedgerStart';

/**
 * "Where the strokes go" (SPEC 3, Ledger): from the Tour line to the team, a round. Each leg's bar grows from the Tour line,
 * leftward for a loss and rightward for a gain, on one scale the data sets (`sgScale`); the team row closes it. On the desk the
 * plaque under it says where to start (`onOpen`); the phone draws that under the hero. With no strokes gained at all the card says
 * who still needs rounds with shots.
 */
export function LedgerLegs({ data, onOpen }: { data: ChTeamStats; onOpen?: OpenPillar }) {
  const rows = [
    ...LEDGER_LEG_PILLARS.map((p) => ({ key: p.id, name: p.name, token: p.token, value: data.legTotals[p.kind.leg] ?? null, team: false })),
    { key: 'team', name: 'Team', token: 'var(--ch-ink-900)', value: data.team.sgMean, team: true },
  ];
  const scale = sgScale(rows.map((r) => r.value));
  if (noParts(data)) return <RoundsWithShots data={data} />;
  return (
    <section className="ch-stl-card ch-stl-legs" data-ch-ledger-card="" aria-labelledby="ch-stl-legs-t">
      <h2 id="ch-stl-legs-t" className="ch-stl-title">
        Where the strokes go
      </h2>
      <p className="ch-stl-sub">From the Tour line to the team, a round</p>
      <div className="ch-stl-legs__axis" aria-hidden="true">
        <span>{tourLine(data.tour)}</span>
      </div>
      <ul className="ch-stl-legs__rows">
        {rows.map((r, j) => {
          const tone = sgTone(r.value);
          const share = r.value == null ? 0 : Math.min(1, Math.abs(r.value) / scale) * 50;
          return (
            <li key={r.key} className={'ch-stl-legs__row' + (r.team ? ' is-team' : '')} aria-label={`${r.name}: ${formatSigned(r.value)} a round`}>
              <LedgerDot token={r.token} square={r.team} />
              <span className="ch-stl-legs__name" aria-hidden="true">
                {r.name}
              </span>
              <span className="ch-stl-legs__rail" aria-hidden="true">
                <span className="ch-stl-legs__zero" />
                {r.value != null && share > 0 && (
                  <span
                    className={`ch-stl-legs__bar is-${r.team ? 'team' : tone}`}
                    data-ch-ledger-bar={j}
                    style={tone === 'gain' ? { left: '50%', width: `${share}%`, transformOrigin: 'left center' } : { right: '50%', width: `${share}%`, transformOrigin: 'right center' }}
                  />
                )}
              </span>
              <span className={`ch-stl-legs__v ch-num is-${tone}`} aria-hidden="true">
                {formatSigned(r.value)}
              </span>
            </li>
          );
        })}
      </ul>
      {onOpen && <LedgerStart data={data} onOpen={onOpen} />}
    </section>
  );
}
