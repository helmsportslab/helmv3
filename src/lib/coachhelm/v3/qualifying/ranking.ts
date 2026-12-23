/**
 * The one qualifier standings order, decided here and nowhere else (owner, 2026-10-28: "the server decides qualifier
 * tie order once, and both Clubhouse and Fairway use it").
 *
 * The rule is the Clubhouse board's (`boardOrder` below; owner decision 10 and decision A, "Match the board"):
 *   1. once the standings are final, full cards come first, then cards with every round in but fewer holes than most, then
 *      cards a round short of the most anyone ranked has; while play is on, cards are compared per 18 holes instead
 *      (`comparePace`);
 *   2. then total to par, then total strokes (`compareStandings`);
 *   3. then the qualifier's tie rule (launch readiness F-04, owner 2026-11-15): `last_round`, the default for a new
 *      qualifier, separates players level on to par and strokes by the lower last round, then the round before, and
 *      so on (the NCAA order for individuals); `coach`, every qualifier made before it, separates nobody;
 *   4. then more rounds played, then name. These two keys only fix the display order inside a tie: players still level
 *      share a position ("T3"), and a tie at the last place on score waits for the coach (Q-114), so name order never
 *      puts anyone in or out.
 *
 * `rankStandings` applies it once and hands back each player's explicit rank (physical order, what the cut lines
 * count), golf position (shared by level players) and tie flag. Every surface reads those instead of sorting itself:
 * the selection workspace and its confirm (loader.ts rankCandidates), the Clubhouse board
 * (src/clubhouse/screens/qualifiers/model.ts), Fairway's live leaderboard (qualifier-display.ts deriveStandings) and
 * Ask's get_qualifiers (chat/read-tools.ts). Callers no longer choose an order.
 *
 * Pure, with no imports, so server and client code can both use it.
 */

export interface StandingKey {
  toPar: number;
  total: number;
  played: number;
  /** The holes in the rounds counted. Left out, every round is 18: a nine-hole card is half a round on pace, not a whole one. */
  holes?: number;
  name: string;
  /** Strokes by qualifier round, index 0 for round 1 (null: no score in that round). Read only by the `last_round` rule. */
  rounds?: ReadonlyArray<number | null>;
}

/**
 * How a qualifier separates players level on to par and strokes. `coach`: nobody is separated, and a tie at the cut
 * waits for the coach (Q-114). `last_round`: the lower score in the last round both played, then the round before.
 */
export type QualifierTieRule = 'coach' | 'last_round';
export const QUALIFIER_TIE_RULES: readonly QualifierTieRule[] = ['coach', 'last_round'];

/** The last round, then the one before: lower is better; 0 when every round both played is level (or there is none). */
export function countback(a: Pick<StandingKey, 'rounds'>, b: Pick<StandingKey, 'rounds'>): number {
  const ra = a.rounds ?? [];
  const rb = b.rounds ?? [];
  for (let i = Math.max(ra.length, rb.length) - 1; i >= 0; i -= 1) {
    const x = ra[i];
    const y = rb[i];
    if (x != null && y != null && x !== y) return x - y;
  }
  return 0;
}

const tieBreak = (rule: QualifierTieRule, a: StandingKey, b: StandingKey): number => (rule === 'last_round' ? countback(a, b) : 0);

export function compareStandings(a: StandingKey, b: StandingKey, rule: QualifierTieRule = 'coach'): number {
  return a.toPar - b.toPar || a.total - b.total || tieBreak(rule, a, b) || b.played - a.played || a.name.localeCompare(b.name, 'en');
}

/** A round's length for the ranking: its holes, or 18 when the round carries none. */
export const roundHoles = (holesPlayed: number | null | undefined): number => (holesPlayed != null && holesPlayed > 0 ? Math.min(18, holesPlayed) : 18);

/** The holes a card is measured over. */
export const cardHoles = (k: Pick<StandingKey, 'played' | 'holes'>): number => k.holes ?? k.played * 18;

/**
 * Q3 (qualifiers audit 2026-12-02): while play is on, a card with fewer rounds in is compared like with like, on its
 * pace per 18 holes: to par, then strokes (cross-multiplied, so no rounding), then the tie rule, more rounds, name.
 * With every card the same length this is the same order as `compareStandings`.
 */
export function comparePace(a: StandingKey, b: StandingKey, rule: QualifierTieRule = 'coach'): number {
  return (
    a.toPar * cardHoles(b) - b.toPar * cardHoles(a) ||
    a.total * cardHoles(b) - b.total * cardHoles(a) ||
    tieBreak(rule, a, b) ||
    b.played - a.played ||
    a.name.localeCompare(b.name, 'en')
  );
}

/** Level on the scoring keys (to par and strokes): such players share a displayed position. */
export function sameStanding(a: Pick<StandingKey, 'toPar' | 'total'>, b: Pick<StandingKey, 'toPar' | 'total'>): boolean {
  return a.toPar === b.toPar && a.total === b.total;
}

/** Level on pace (to par and strokes per 18 holes), the mid-play rule (Q3). */
export function samePace(a: Pick<StandingKey, 'toPar' | 'total' | 'played' | 'holes'>, b: Pick<StandingKey, 'toPar' | 'total' | 'played' | 'holes'>): boolean {
  return a.toPar * cardHoles(b) === b.toPar * cardHoles(a) && a.total * cardHoles(b) === b.total * cardHoles(a);
}

/**
 * Q3: whether the standings are final, so a card a round short ranks below every full card. That is once the qualifier
 * is completed, or once the coach has closed selection (the squad is chosen from final standings). Before that the
 * board compares like with like (`comparePace`), so it does not flip each time a round is posted.
 */
export function standingsFinal(status: string | null | undefined, selectionState: string | null | undefined): boolean {
  return status === 'completed' || selectionState === 'closed' || selectionState === 'selected';
}

/**
 * The board order (owner decision 10, B13.3): a card with fewer rounds in than the most anyone in the set has is
 * "short" and goes below every full card, so a player who skipped a round never stands over one who played it; inside
 * each group, `compareStandings`. Two players are level (share a position, or tie at the cut) only inside one group.
 *
 * Built over the ranked set (every player with a scored round): "short" is measured against the most rounds in that
 * set. Prefer `rankStandings`, which applies it and assigns rank and position.
 */
export interface BoardOrder {
  /** Fewer rounds in than the most anyone in the set has. */
  short: (k: Pick<StandingKey, 'played'>) => boolean;
  /**
   * Once final: full cards (every round, and as many holes as most cards), then every round in but fewer holes, then a
   * round missing; inside each group, `compareStandings`. Before, on pace.
   */
  compare: (a: StandingKey, b: StandingKey) => number;
  /** In the same group, level on to par and strokes, and not separated by the tie rule. */
  level: (a: Pick<StandingKey, 'played' | 'holes' | 'toPar' | 'total' | 'rounds'>, b: Pick<StandingKey, 'played' | 'holes' | 'toPar' | 'total' | 'rounds'>) => boolean;
}

/** The commonest length, the longer one on an even split; 0 with none. */
function commonest(lengths: Iterable<number>): number {
  const count = new Map<number, number>();
  for (const holes of lengths) count.set(holes, (count.get(holes) ?? 0) + 1);
  let usual = 0;
  for (const [holes, n] of count) {
    const best = count.get(usual) ?? 0;
    if (n > best || (n === best && holes > usual)) usual = holes;
  }
  return usual;
}

/**
 * The length most cards with every round in have (the longer one on an even split). A card under it is short: one nine-hole
 * card among 18s goes below them, while one player who played 18 in a nine-hole round does not push everyone else down.
 */
const usualHoles = (cards: ReadonlyArray<Pick<StandingKey, 'played' | 'holes'>>): number => commonest(cards.map(cardHoles));

/**
 * The length most of the field's rounds have, for `countedRoundIndexes`: 9 in a nine-hole qualifier, else 18. Pass each
 * scored round of the players still in the field (`roundHoles`), so a withdrawn player never sets it.
 */
export const usualRoundHoles = (lengths: Iterable<number>): number => commonest(lengths) || 18;

export function boardOrder(ranked: Iterable<Pick<StandingKey, 'played' | 'holes'>>, rule: QualifierTieRule = 'coach', final = true): BoardOrder {
  const cards = [...ranked];
  const most = cards.reduce((m, k) => Math.max(m, k.played), 0);
  const usual = usualHoles(cards.filter((k) => k.played === most));
  const short = (k: Pick<StandingKey, 'played'>) => k.played < most;
  // Q3: a short card goes below the full ones only once the standings are final; before, every card is compared on pace.
  // A nine-hole card among 18s goes below them too (`usualHoles`), but no round is missing, so it stays above one that is.
  const group = (k: Pick<StandingKey, 'played' | 'holes'>): 0 | 1 | 2 => (!final ? 0 : short(k) ? 2 : cardHoles(k) < usual ? 1 : 0);
  return {
    short,
    compare: (a, b) => group(a) - group(b) || (final ? compareStandings(a, b, rule) : comparePace(a, b, rule)),
    level: (a, b) =>
      group(a) === group(b) && (final ? sameStanding(a, b) : samePace(a, b)) && (rule !== 'last_round' || countback(a, b) === 0),
  };
}

/** A round as the counting rule reads it: its qualifier round (null when none was stored), strokes and to par. */
export interface SlotRound {
  number: number | null;
  total: number | null;
  toPar: number | null;
}

/**
 * The rounds that count for one player, one a qualifier round (P009 parity; Q2 and Q16 of the qualifiers audit): a round
 * needs strokes and a to par; the first round listed in a numbered slot stands and a second in it does not count; a
 * round with no stored number fills the lowest slot left free (1..`numRounds`), so several of them never all count, and
 * one with no slot left does not count. Returns each counted round's input index with the slot it counts in, numbered
 * rounds first in input order, then the unnumbered. `numRounds` left out (an older caller) leaves the slots unbounded.
 */
export function slottedRounds(rounds: ReadonlyArray<SlotRound>, numRounds?: number | null): Array<{ index: number; slot: number }> {
  const taken = new Set<number>();
  const out: Array<{ index: number; slot: number }> = [];
  const scored = (r: SlotRound) => r.total != null && r.toPar != null;
  rounds.forEach((r, index) => {
    if (!scored(r) || r.number == null || taken.has(r.number)) return;
    taken.add(r.number);
    out.push({ index, slot: r.number });
  });
  const cap = numRounds != null && numRounds > 0 ? numRounds : Infinity;
  rounds.forEach((r, index) => {
    if (!scored(r) || r.number != null) return;
    let slot = 1;
    while (taken.has(slot)) slot += 1;
    if (slot > cap) return;
    taken.add(slot);
    out.push({ index, slot });
  });
  return out;
}

/**
 * Q4: the rounds a player still owes. With best N counting (F-06) a player owes N, not every scheduled round; a player
 * out of the field (WD, DQ, left the team) owes none.
 */
export function roundsOwed(played: number, numRounds: number, countBest: number | null | undefined, out = false): number {
  if (out) return 0;
  const need = countBest != null && countBest > 0 ? Math.min(countBest, numRounds) : numRounds;
  return Math.max(0, need - played);
}

/**
 * F-06: the rounds that count when a qualifier counts each player's best `best` rounds. Rounds of the field's
 * `usual` length (`usualRoundHoles`) count first, so a low nine-hole score among 18s, or a stray 18 among nines, never
 * costs the player their place; a round of another length only makes up the number. Then lower to par per 18 holes is
 * better, then fewer strokes per 18, then the earlier round (so the same rounds are dropped on every surface). `holes`
 * and `usual` left out are 18. With `best` null, or a player with no more rounds than it, every round counts. Returns the
 * indexes of the counted rounds, in input order, so a caller sums its own fields and marks the rest dropped.
 */
export function countedRoundIndexes(rounds: ReadonlyArray<{ toPar: number; total: number; holes?: number }>, best: number | null, usual = 18): number[] {
  const all = rounds.map((_, i) => i);
  if (best == null || rounds.length <= best) return all;
  const holes = (i: number) => roundHoles(rounds[i]!.holes);
  const unusual = (i: number) => Number(holes(i) !== usual);
  const per18 = (a: number, b: number, key: 'toPar' | 'total') => rounds[a]![key] * holes(b) - rounds[b]![key] * holes(a);
  return all
    .slice()
    .sort((a, b) => unusual(a) - unusual(b) || per18(a, b, 'toPar') || per18(a, b, 'total') || a - b)
    .slice(0, best)
    .sort((a, b) => a - b);
}

/** One scored player placed by the one order. */
export interface PlacedStanding<T> {
  item: T;
  /** 1-based physical order among the scored players: what the cut lines and "top N" count. */
  rank: number;
  /** Golf position: level players (same group, same to par and strokes) share it, and the next one skips (1, T2, T2, 4). */
  position: number;
  /** Shares its position with another player. */
  tied: boolean;
  /** A card a round short of the most anyone ranked has (owner decision 10). */
  short: boolean;
}

/**
 * Rank scored players once, in the one order. `scored` must hold only players with a counted round; the input is not
 * mutated and its order never matters. Every qualifier surface takes its order, rank and positions from here.
 */
export function rankStandings<T>(scored: ReadonlyArray<T>, keyOf: (item: T) => StandingKey, rule: QualifierTieRule = 'coach', final = true): PlacedStanding<T>[] {
  const keyed = scored.map((item) => ({ item, key: keyOf(item) }));
  const order = boardOrder(
    keyed.map((k) => k.key),
    rule,
    final,
  );
  keyed.sort((a, b) => order.compare(a.key, b.key));
  const placed: PlacedStanding<T>[] = [];
  keyed.forEach(({ item, key }, i) => {
    const prev = placed[i - 1];
    const levelWithPrev = prev !== undefined && order.level(keyed[i - 1]!.key, key);
    if (levelWithPrev) prev.tied = true;
    placed.push({ item, rank: i + 1, position: levelWithPrev ? prev.position : i + 1, tied: levelWithPrev, short: order.short(key) });
  });
  return placed;
}
