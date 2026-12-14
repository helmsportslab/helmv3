/**
 * Team stats "Strokes ledger" (docs/clubhouse/team-stats-ledger/DATA-CONTRACT.md): the figures the ledger adds to the team
 * page, each derived from a read `loadTeamStats` already makes. Pure, and every figure optional: absent means the widget
 * that reads it hides or shows its empty line, never a made-up value. Strokes gained here is the team's own baseline
 * (`ChTeamStats.tour`, PGA Tour or LPGA Tour), never D1 or college.
 */
import { effectiveCount, weightedMean, type HoleCount } from './stats-weight';

/** The fewest weeks with a strokes gained figure before the ring says how much of the first week's gap is closed. */
export const GAP_CLOSED_MIN_WEEKS = 4;
/** The whole rounds a player needs in a leg before their newer half is set against their older half (as the grid's change). */
export const MOVER_MIN_ROUNDS = 4;

/** How much of the window's first week's gap to the Tour the latest week has closed. */
export interface ChLedgerGap {
  /** Whole percent of the first week's gap closed; negative when the gap widened. */
  pct: number;
  /** The first and the latest week's team strokes gained a round. */
  from: number;
  to: number;
  /** The first week's first day (YYYY-MM-DD), for "From −2.8 in August"; absent when the page has no week starts. */
  fromWeek?: string;
}

/** The player whose newer half moved most in one leg against their older half (strokes a round). */
export interface ChLedgerMover {
  playerId: string;
  name: string;
  /** The leg's index in `LEGS` (tee, approach, around the green, putting). */
  leg: number;
  /** Newer half less older half, strokes gained a round; positive is better. */
  delta: number;
}

/** A tournament on the team's schedule: the trend chart's pins and the Up next tile. */
export interface ChLedgerEvent {
  id: string;
  name: string;
  /** YYYY-MM-DD. */
  startDate: string;
  endDate: string;
}

/** The ledger's fields on `ChTeamStats`. Present only when the flag is on and the field has data. */
export interface ChTeamLedgerFields {
  /** Fairways hit over fairways played in the window's rounds, whole percent. */
  fairwaysRate?: number;
  /** The team's Tour's fairways hit rate (golf_pga_standards `fairway_pct`), whole percent; absent when the Tour publishes none. */
  fairwaysTour?: number;
  /** Double bogeys or worse a round (per 18 holes) over the window, one decimal. */
  doublesPerRound?: number;
  gapClosed?: ChLedgerGap;
  /** The leg (index in `LEGS`) losing most to the Tour. */
  biggestGap?: number;
  /** That leg's share of the strokes the losing legs give away, whole percent. */
  gapShare?: number;
  mover?: ChLedgerMover;
  /** Tournaments that start inside the window, oldest first (the chart's pins). */
  events?: ChLedgerEvent[];
  /** The next tournament after today; null when none is scheduled. */
  nextEvent?: ChLedgerEvent | null;
  /** Today on the team's calendar (YYYY-MM-DD), the day the Up next count reads from. */
  ledgerToday?: string;
  /** The tournaments read failed: no pins, a quiet Up next line, and the footnote says so. Never fails the page. */
  eventsError?: boolean;
}

type FairwayRow = { fairways_hit: number | null; fairways_total: number | null };

/** Fairways hit over fairways played, summed over the rows that have both; null with no fairway recorded. */
export function fairwaysRate(rows: ReadonlyArray<FairwayRow | null | undefined>): number | null {
  let hit = 0;
  let total = 0;
  for (const r of rows) {
    if (!r || r.fairways_hit == null || r.fairways_total == null || r.fairways_total <= 0) continue;
    hit += r.fairways_hit;
    total += r.fairways_total;
  }
  return total > 0 ? Math.round((hit / total) * 100) : null;
}

type DoublesRow = HoleCount & { doubles: number | null };

/** Double bogeys and worse a round, per 18 holes, one decimal; null with no round whose hole counts are known. */
export function doublesPerRound(rounds: DoublesRow[]): number | null {
  const v = weightedMean(rounds, (r) => r.doubles);
  return v == null ? null : Math.round(v * 10) / 10;
}

/** A round's double bogeys and worse from its cache row; null when either count is unknown. */
export function doublesOf(row: { double_bogeys: number | null; triple_plus: number | null } | null | undefined): number | null {
  if (!row || row.double_bogeys == null || row.triple_plus == null) return null;
  return row.double_bogeys + row.triple_plus;
}

/**
 * `(first − last) / first` over the weeks with a figure: how much of the first week's gap to the Tour is closed. Absent when
 * the first week is not behind the Tour (no gap to close) or fewer than `GAP_CLOSED_MIN_WEEKS` weeks have a figure.
 */
export function gapClosed(weeks: ReadonlyArray<number | null>, starts?: ReadonlyArray<string>): ChLedgerGap | null {
  const known = weeks.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v != null);
  if (known.length < GAP_CLOSED_MIN_WEEKS) return null;
  const first = known[0]!;
  const last = known[known.length - 1]!;
  if (first.v >= 0) return null;
  const pct = Math.round(((first.v - last.v) / first.v) * 100);
  const fromWeek = starts?.[first.i];
  return { pct: Object.is(pct, -0) ? 0 : pct, from: first.v, to: last.v, ...(fromWeek ? { fromWeek } : {}) };
}

/** The leg losing most to the Tour (lowest strokes gained), only when it is losing; null when no leg is. */
export function biggestGap(legTotals: ReadonlyArray<number | null>): number | null {
  let at: number | null = null;
  legTotals.forEach((v, i) => {
    if (v != null && v < 0 && (at == null || v < legTotals[at]!)) at = i;
  });
  return at;
}

/** That leg's share of what every losing leg gives away, whole percent; null without a biggest gap. */
export function gapShare(legTotals: ReadonlyArray<number | null>, gap: number | null): number | null {
  if (gap == null) return null;
  const losing = legTotals.reduce<number>((a, v) => (v != null && v < 0 ? a + v : a), 0);
  const mine = legTotals[gap];
  if (mine == null || losing >= 0) return null;
  return Math.round((mine / losing) * 100);
}

/**
 * One player's newer half against their older half in one leg: the rounds with that leg, oldest first, split in two (an odd
 * one out is in the older half's place, as the grid's change does), per 18 holes. Null under `MOVER_MIN_ROUNDS` whole rounds.
 */
export function legHalfChange<T extends HoleCount>(oldestFirst: T[], pick: (r: T) => number | null | undefined): number | null {
  const withLeg = oldestFirst.filter((r) => pick(r) != null);
  if (effectiveCount(withLeg, pick) < MOVER_MIN_ROUNDS) return null;
  const half = Math.floor(withLeg.length / 2);
  const older = weightedMean(withLeg.slice(0, half), pick);
  const newer = weightedMean(withLeg.slice(withLeg.length - half), pick);
  return older == null || newer == null ? null : newer - older;
}

/** The largest change (either way) in any leg across the players; null when no player has both halves in any leg. */
export function biggestMover(changes: ReadonlyArray<{ playerId: string; name: string; legs: ReadonlyArray<number | null> }>): ChLedgerMover | null {
  let best: ChLedgerMover | null = null;
  for (const p of changes) {
    p.legs.forEach((delta, leg) => {
      if (delta == null || !Number.isFinite(delta)) return;
      if (!best || Math.abs(delta) > Math.abs(best.delta)) best = { playerId: p.playerId, name: p.name, leg, delta };
    });
  }
  return best;
}

/**
 * The tournaments the ledger shows: those starting inside the window (`from` to `today`, inclusive), oldest first, and the
 * next one to start after today. Rows are the team's tournaments in any order.
 */
export function ledgerEvents(rows: ReadonlyArray<ChLedgerEvent>, from: string | null, today: string): { events: ChLedgerEvent[]; nextEvent: ChLedgerEvent | null } {
  const sorted = [...rows].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id));
  const events = from == null ? [] : sorted.filter((e) => e.startDate >= from && e.startDate <= today);
  const nextEvent = sorted.find((e) => e.startDate > today) ?? null;
  return { events, nextEvent };
}

/** Everything the ledger derives from what the team page already read. Each field is left out when it has no data. */
export function ledgerFields(input: {
  fairwayRows: ReadonlyArray<FairwayRow | null | undefined>;
  doubleRounds: DoublesRow[];
  teamSgWeeks: ReadonlyArray<number | null>;
  weekStarts?: ReadonlyArray<string>;
  legTotals: ReadonlyArray<number | null>;
  playerLegChanges: ReadonlyArray<{ playerId: string; name: string; legs: ReadonlyArray<number | null> }>;
}): ChTeamLedgerFields {
  const out: ChTeamLedgerFields = {};
  const fw = fairwaysRate(input.fairwayRows);
  if (fw != null) out.fairwaysRate = fw;
  const dbl = doublesPerRound(input.doubleRounds);
  if (dbl != null) out.doublesPerRound = dbl;
  const gap = gapClosed(input.teamSgWeeks, input.weekStarts);
  if (gap) out.gapClosed = gap;
  const big = biggestGap(input.legTotals);
  if (big != null) {
    out.biggestGap = big;
    const share = gapShare(input.legTotals, big);
    if (share != null) out.gapShare = share;
  }
  const mover = biggestMover(input.playerLegChanges);
  if (mover) out.mover = mover;
  return out;
}
