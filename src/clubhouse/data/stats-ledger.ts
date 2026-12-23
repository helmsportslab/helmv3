/**
 * Team stats "Strokes ledger" (docs/clubhouse/team-stats-ledger/DATA-CONTRACT.md): the figures the ledger adds to the team
 * page, each derived from a read `loadTeamStats` already makes. Pure, and every figure optional: absent means the widget
 * that reads it hides or shows its empty line, never a made-up value. Strokes gained here is the team's own baseline
 * (`ChTeamStats.tour`), never D1 or college.
 */
import { deltaTone, diffSe, POOLED_LEG_SD, sampleSd, standardError, WEEK_MIN_ROUNDS } from '../lib/stats-signal';
import { effectiveCount, weightedMean, windowChangeSe, type HoleCount } from './stats-weight';

/** The fewest such weeks before the trend says what a usual week is. */
export const USUAL_MIN_WEEKS = 4;
/** The most players the movers tile names. */
export const MOVERS_MAX = 3;
/** The whole rounds a player needs in a leg before their newer half is set against their older half (as the grid's change). */
export const MOVER_MIN_ROUNDS = 4;

/** The team's usual week: one spread of its weekly strokes gained either side of their mean. */
export interface ChLedgerUsual {
  lo: number;
  hi: number;
}

/** A change and its standard error (null when there are too few rounds to measure one). */
export interface ChLegChange {
  delta: number;
  se: number | null;
}

/** A player whose newer half moved past its normal swing in one leg against their older half (strokes a round). */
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
  /** `calendar`: only on the team's calendar, not set up under Tournaments, so it opens there. Absent is a tournament. */
  source?: 'calendar';
}

/** The ledger's fields on `ChTeamStats`. Present only when the flag is on and the field has data. */
export interface ChTeamLedgerFields {
  /** Fairways hit over fairways played in the window's rounds, whole percent. */
  fairwaysRate?: number;
  /** The team's Tour's fairways hit rate (golf_pga_standards `fairway_pct`), whole percent; absent when the Tour publishes none. */
  fairwaysTour?: number;
  /** Double bogeys or worse a round (per 18 holes) over the window, one decimal. */
  doublesPerRound?: number;
  /** The whole rounds behind each week of the team's trend, week for week. */
  sgWeekRounds?: number[];
  sgUsual?: ChLedgerUsual;
  /** The leg (index in `LEGS`) losing most to the Tour. */
  biggestGap?: number;
  /** That leg's share of the strokes the losing legs give away, whole percent. */
  gapShare?: number;
  /** Players whose change is past its normal swing; empty when players were measured and nobody is past it. */
  movers?: ChLedgerMover[];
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
 * The band behind the trend: the mean week and one spread either side, over the weeks that rest on `WEEK_MIN_ROUNDS` whole rounds.
 * Null under `USUAL_MIN_WEEKS` such weeks, or when they have no spread to draw. It replaced a ring that set the first week with
 * rounds against the last (stats root cause STAT-C2): −6, −3, −3, −3, −5 read "17% closed" on one bad week at the start.
 */
export function usualWeek(weeks: ReadonlyArray<number | null>, rounds: ReadonlyArray<number>): ChLedgerUsual | null {
  const full = weeks.filter((v, i): v is number => v != null && (rounds[i] ?? 0) >= WEEK_MIN_ROUNDS);
  if (full.length < USUAL_MIN_WEEKS) return null;
  const sd = sampleSd(full);
  if (sd == null || !(sd > 0)) return null;
  const mean = full.reduce((a, b) => a + b, 0) / full.length;
  return { lo: mean - sd, hi: mean + sd };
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

/** Each leg's pooled spread, in `LEGS` order: the fallback while a half has under five rounds. */
const LEG_SD = [POOLED_LEG_SD.tee, POOLED_LEG_SD.approach, POOLED_LEG_SD.around, POOLED_LEG_SD.putting];

/**
 * One player's newer half against their older half in one leg (its index in `LEGS`): the rounds with that leg, oldest first, split
 * in two (an odd one out is in the older half's place, as the grid's change does), per 18 holes, with the change's standard error.
 * Null under `MOVER_MIN_ROUNDS` whole rounds.
 */
export function legHalfChange<T extends HoleCount>(oldestFirst: T[], pick: (r: T) => number | null | undefined, leg: number): ChLegChange | null {
  const withLeg = oldestFirst.filter((r) => pick(r) != null);
  if (effectiveCount(withLeg, pick) < MOVER_MIN_ROUNDS) return null;
  const half = Math.floor(withLeg.length / 2);
  const before = withLeg.slice(0, half);
  const after = withLeg.slice(withLeg.length - half);
  return legWindowChange(after, before, pick, leg);
}

/** A leg's change between two sets of rounds, per 18 holes, with its standard error: the rounds' own, else the leg's pooled spread. */
export function legWindowChange<T extends HoleCount>(after: T[], before: T[], pick: (r: T) => number | null | undefined, leg: number): ChLegChange | null {
  const older = weightedMean(before, pick);
  const newer = weightedMean(after, pick);
  if (older == null || newer == null) return null;
  const pooled = (rs: T[]) => standardError(LEG_SD[leg]!, effectiveCount(rs, pick));
  return { delta: newer - older, se: windowChangeSe(after, before, pick, null) ?? diffSe(pooled(after), pooled(before)) };
}

/**
 * The players whose change in a leg is past its normal swing (`deltaTone`, the page's one test), each by the leg that moved most:
 * those slipping first, then those climbing, the largest first, `MOVERS_MAX` in all. Empty when nobody is past it; null when no
 * player has both halves in any leg. It named the largest change either way, tested or not (stats root cause STAT-C3).
 */
export function biggestMovers(changes: ReadonlyArray<{ playerId: string; name: string; legs: ReadonlyArray<ChLegChange | null> }>): ChLedgerMover[] | null {
  if (!changes.some((p) => p.legs.some((c) => c != null))) return null;
  const moved = changes.flatMap((p) => {
    const past = p.legs.flatMap((c, leg) => (c && deltaTone(c.delta, c.se, false) ? [{ playerId: p.playerId, name: p.name, leg, delta: c.delta }] : []));
    return past.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 1);
  });
  return moved.sort((a, b) => Number(a.delta > 0) - Number(b.delta > 0) || Math.abs(b.delta) - Math.abs(a.delta)).slice(0, MOVERS_MAX);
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
  sgWeekRounds: number[];
  legTotals: ReadonlyArray<number | null>;
  playerLegChanges: ReadonlyArray<{ playerId: string; name: string; legs: ReadonlyArray<ChLegChange | null> }>;
}): ChTeamLedgerFields {
  const out: ChTeamLedgerFields = {};
  const fw = fairwaysRate(input.fairwayRows);
  if (fw != null) out.fairwaysRate = fw;
  const dbl = doublesPerRound(input.doubleRounds);
  if (dbl != null) out.doublesPerRound = dbl;
  if (input.sgWeekRounds.length) out.sgWeekRounds = input.sgWeekRounds;
  const usual = usualWeek(input.teamSgWeeks, input.sgWeekRounds);
  if (usual) out.sgUsual = usual;
  const big = biggestGap(input.legTotals);
  if (big != null) {
    out.biggestGap = big;
    const share = gapShare(input.legTotals, big);
    if (share != null) out.gapShare = share;
  }
  const movers = biggestMovers(input.playerLegChanges);
  if (movers) out.movers = movers;
  return out;
}
