'use client';

import type { ChDrillScoring } from '../../data/practice-scores';
import { formatFixed, printedDelta } from '../../lib/format';
import { plural } from '../../lib/plural';
import { useChPhone } from '../../lib/use-phone';
import { Avatar } from '../../ui/Avatar';
import { StatFigure } from '../../ui/Brass';

type Board = NonNullable<NonNullable<ChDrillScoring['board']>>;

/** A phone shows the newest few: the last practice is never the column past the edge. */
const PHONE_DAYS = 4;
function newest(board: Board, n: number): Pick<Board, 'days' | 'rows'> {
  if (board.days.length <= n) return board;
  const rows = board.rows.flatMap((r) => {
    const scores = r.scores.slice(-n);
    const had = scores.filter((v): v is number => v != null);
    return had.length ? [{ ...r, scores, best: Math.max(...had) }] : [];
  });
  return { days: board.days.slice(-n), rows };
}

const toNewest = (el: HTMLDivElement | null) => {
  if (el) el.scrollLeft = el.scrollWidth;
};

/**
 * A scored drill's two questions, for a coach (1 Jan 2027): is the team getting better at it, and who is. The team's average each time
 * it was scored as columns from zero, and every player's scores under the same columns with their best ringed in brass.
 */
export function DrillBoard({ board }: { board: Board }) {
  const phone = useChPhone();
  const { days, rows } = phone ? newest(board, PHONE_DAYS) : board;
  const top = board.format === 'makes' ? (board.attempts ?? 1) : Math.max(1, ...days.map((d) => d.average));
  const last = days[days.length - 1]!;
  const before = days[days.length - 2];
  const unit = board.format === 'makes' ? ` of ${board.attempts}` : ' pts';
  const diff = before ? printedDelta(last.average - before.average, 1) : null;
  return (
    <div className="ch-prw-dboard ch-br-rim">
      <StatFigure
        size="lg"
        label={`The team’s average, ${last.when}`}
        value={formatFixed(last.average, 1)}
        unit={unit.trim()}
        context={`${diff == null ? 'The first time it was scored this way.' : diff === 0 ? `Level with ${before!.when}.` : `${formatFixed(Math.abs(diff), 1)} ${diff > 0 ? 'up on' : 'down on'} ${before!.when}.`} ${plural(last.players, 'player')} scored.`}
      />
      {/* Where the columns don't all fit, it opens on the newest and the names stay put. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls when there are more practices than fit; a region, not a control */}
      <div ref={toNewest} className="ch-prw-dboard__scroll" role="region" aria-label="Scores by practice" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Team average</th>
              {days.map((d) => (
                <th key={d.planId} scope="col" className="ch-num">
                  <span className="ch-prw-dboard__col">
                    <span>
                      <small>{formatFixed(d.average, 1)}</small>
                      <i aria-hidden="true" style={{ height: `${Math.max(0, (d.average / top) * 100)}%` }} />
                    </span>
                    <span>{d.when}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bestAt = r.scores.lastIndexOf(r.best);
              return (
                <tr key={r.playerId}>
                  <th scope="row">
                    <span>
                      <Avatar name={r.name} size="xs" />
                      <span>{r.name}</span>
                    </span>
                  </th>
                  {r.scores.map((v, i) => (
                    <td key={days[i]!.planId} className="ch-num">
                      {v == null ? (
                        <span className="is-none">
                          <span aria-hidden="true">—</span>
                          <span className="ch-sr-only">No score</span>
                        </span>
                      ) : (
                        <span className={i === bestAt && days.length > 1 ? 'is-best' : undefined}>
                          {v}
                          {i === bestAt && days.length > 1 && <span className="ch-sr-only">, their best</span>}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {days.length > 1 && (
        <p className="ch-prw-foot ch-prw-dboard__key">
          <i aria-hidden="true" /> Each player’s best of the last {days.length}
        </p>
      )}
    </div>
  );
}
