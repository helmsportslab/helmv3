import { ScoreMark } from '../ui/ScoreMark';
import { nextHole, orderedHoles, type LiveLane } from './model';
import type { LaneChange } from './use-live-rounds';

/**
 * The scoreboard's own row: every hole's score as a figure under its hole's number, drawn where the row has the room (live.css
 * draws the small marks instead on a phone). The columns are the holes of the course, so a player who started on 10 still has 1
 * under 1, and a nine-hole round leaves the other nine blank. Hidden from VoiceOver like the marks: the lane's label says it, and the player's round has the card as a table.
 */

const range = (from: number): number[] => Array.from({ length: 9 }, (_, i) => from + i);

/** The nines a set of lanes plays: one for a nine-hole day, else both. */
export function boardHoles(lanes: readonly LiveLane[]): number[] {
  const on = new Set(lanes.flatMap((l) => orderedHoles(l).map((h) => h.n)));
  const nines = [range(1), range(10)].filter((nine) => nine.some((n) => on.has(n)));
  return nines.length === 1 ? nines[0]! : [...range(1), ...range(10)];
}

export function HoleFigures({ lane, change, reduced, holes = boardHoles([lane]) }: { lane: LiveLane; change?: LaneChange; reduced: boolean; holes?: readonly number[] }) {
  const by = new Map(orderedHoles(lane).map((h) => [h.n, h]));
  const next = nextHole(lane)?.hole ?? null;
  const fresh = new Set(change?.holes ?? []);
  return (
    <span className="ch-lv-figs" aria-hidden="true">
      {holes.map((n) => {
        const h = by.get(n);
        const isFresh = fresh.has(n);
        return (
          <span key={`${n}-${isFresh ? change?.n : 0}`} className="ch-lv-fig" data-hole={n} data-turn={n === 10 ? '' : undefined} data-current={n === next ? '' : undefined} data-fresh={isFresh && !reduced ? '' : undefined} data-ring={isFresh && reduced ? '' : undefined}>
            {h?.score != null ? <ScoreMark score={h.score} par={h.par} size="sm" hidden /> : h && <i className="ch-lv-fig__open" />}
          </span>
        );
      })}
    </span>
  );
}

/** The holes' numbers over the columns, and their pars when everyone on the board plays the same ones. */
export function BoardHead({ holes, pars }: { holes: readonly number[]; pars: ReadonlyMap<number, number> | null }) {
  const row = (label: string, text: (n: number) => number | string, kind: string, end: string) => (
    <div className="ch-lv-bhead__row" data-row={kind}>
      <span className="ch-lv-bhead__label">{label}</span>
      <span className="ch-lv-figs">
        {holes.map((n) => (
          <span key={n} className="ch-lv-fig ch-num" data-turn={n === 10 ? '' : undefined}>
            {text(n)}
          </span>
        ))}
      </span>
      <span className="ch-lv-bhead__end">{end}</span>
    </div>
  );
  return (
    <div className="ch-lv-bhead" aria-hidden="true">
      {row('Hole', (n) => n, 'hole', 'To par')}
      {pars && row('Par', (n) => pars.get(n) ?? '', 'par', '')}
    </div>
  );
}

/** One par a hole across these lanes, or null when two players' holes differ (two courses, or two sets of tees). */
export function sharedPars(lanes: readonly LiveLane[]): Map<number, number> | null {
  const pars = new Map<number, number>();
  for (const l of lanes)
    for (const h of l.holes) {
      if (h.par == null) continue;
      if (pars.has(h.n) && pars.get(h.n) !== h.par) return null;
      pars.set(h.n, h.par);
    }
  return pars.size ? pars : null;
}
