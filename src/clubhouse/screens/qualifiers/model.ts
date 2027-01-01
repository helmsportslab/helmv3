/**
 * Qualifiers, pure logic shared by the loader, the screens, the preview and
 * the tests. Nothing here reads the database or the clock.
 *
 * Which rounds count (P009 parity, 2026-10-17): a round linked to the
 * qualifier by `qualifier_id` (never by date), completed, not a test, with a
 * total and a to-par; a second round in one numbered slot counts once. The
 * player must be entered. This is the round set production commits the squad
 * from (`loadQualifyingWorkspace`), so the board shows what confirm writes.
 *
 * Ranking (D-33): players with a scored round first, placed by the one order
 * in src/lib/coachhelm/v3/qualifying/ranking.ts (`rankStandings`: a card a
 * round short below every full card, owner decision 10; then to par,
 * strokes, more rounds, name). This runs on the server (data/qualifiers.ts),
 * and the screens draw the rows as given. The selection workspace and its
 * Confirm squad, Fairway's leaderboard and workspace, and Ask's
 * get_qualifiers place with the same function (owner, 2026-10-28: the
 * server decides tie order once). Two scored players tie only when to par
 * and total strokes both match and neither card is short of the other; ties
 * share a position shown with a T
 * (docs/clubhouse/pages/P009-qualifiers/WIRING.md, "Standings parity").
 */

import { boardOrder, cardHoles, countedRoundIndexes, rankStandings, roundHoles, roundsOwed, slottedRounds, standingsFinal, usualRoundHoles, type QualifierTieRule } from '@/lib/coachhelm/v3/qualifying/ranking';
import type { EntryOut } from '@/lib/golf/qualifier-adjustments';
import { namesMatch } from '@/lib/golf/course-library';
import { countBestSentence, tieRuleSentence } from '@/lib/golf/qualifier-rules';
import { qualifierState, type ChEventState } from '../../lib/event-state';
import { plural, pluralWord } from '../../lib/plural';
import { tidyCourseName } from '../../lib/course-name';
import { firstName } from '../../lib/names';
import { zoneFormat } from '../../lib/zone-format';
import { isoDay } from '../../lib/dates';
import { formatAvg, formatToPar } from '../../lib/format';

export type ChQStatus = 'upcoming' | 'in_progress' | 'completed';
export type ChQSelectionState = 'open' | 'scoring' | 'closed' | 'selected';
export type ChQRowState = 'qualifying' | 'bubble' | 'qualified' | 'selected' | 'pick' | null | 'tie';

export interface ChQRound {
  id: string;
  playerId: string;
  /** qualifier_round_number: the slot this round fills (1..num_rounds). */
  number: number;
  total: number | null;
  toPar: number | null;
  date: string;
  course: string | null;
  /** The library course it was played at, when the round has one: read for a coach only. */
  courseId?: string;
  holesPlayed: number | null;
  /**
   * False when the round has no stored qualifier_round_number: it is drawn as round 1 but is never taken for a second
   * round in slot 1, so it still counts (as the selection workspace counts it). Left out, the number is the stored one.
   */
  numbered?: boolean;
  /** A coach corrected this round's score on the qualifier (Q1): `from` is the strokes the card had, null for a round the coach entered. */
  corrected?: { from: number | null };
}

/** The columns of a golf_rounds row the board reads. */
export interface ChQRoundRow {
  id: string;
  player_id: string;
  qualifier_round_number: number | null;
  total_score: number | null;
  score_to_par: number | null;
  round_date: string;
  course_name: string | null;
  course_id?: string | null;
  holes_played: number | null;
  /** When read, a round counts only if completed and not a test (the loader also filters on both). */
  status?: string | null;
  is_test?: boolean | null;
  /** Laid on by a coach's correction (`applyScoreCorrections`): the strokes before it, null for an entered round. */
  corrected_from?: number | null;
}

/** Whether a read round row may count on the board: completed and not a test. The rounds read filters on the same two. */
export function countsOnBoard(r: Pick<ChQRoundRow, 'status' | 'is_test'>): boolean {
  return (r.status === undefined || r.status === 'completed') && r.is_test !== true;
}

/** A read round row as the board's round. */
export function roundOfRow(r: ChQRoundRow): ChQRound {
  return {
    id: r.id,
    playerId: r.player_id,
    number: r.qualifier_round_number ?? 1,
    total: r.total_score,
    toPar: r.score_to_par,
    date: r.round_date,
    course: r.course_name,
    ...(r.course_id ? { courseId: r.course_id } : {}),
    holesPlayed: r.holes_played,
    ...(r.qualifier_round_number == null ? { numbered: false } : {}),
    ...(r.corrected_from !== undefined ? { corrected: { from: r.corrected_from } } : {}),
  };
}

export interface ChQHole {
  n: number;
  par: number;
  score: number | null;
}

export interface ChQEntrant {
  playerId: string;
  name: string;
  classYear: string | null;
  /**
   * Out of the field (Q10, Q11): withdrew (WD), disqualified (DQ) or left the team. Such a player is drawn below the
   * field with their rounds, never takes a place, and is never "missed" or owed a round.
   */
  out?: EntryOut;
  /** Still on the team but no longer on the active roster (named by the staff read): ranked in the field as anyone. */
  inactive?: boolean;
}

export interface ChQRow extends ChQEntrant {
  /** 1-based position, shared by ties; null when no round is in. */
  position: number | null;
  tied: boolean;
  played: number;
  toPar: number | null;
  total: number | null;
  /** Average over full (18-hole) rounds only; null when there are none. */
  avg: number | null;
  /** Rounds left out of the average because they weren't 18 holes. */
  shortRounds: number;
  /** The holes in the counted rounds, set only when one of them was not 18 (nine-hole cards): pace is per 18 holes. */
  holes?: number;
  /** Places gained (positive) or lost (negative) since the previous round; null when there is nothing to compare. */
  move: number | null;
  /**
   * A card a round short, once the event is complete (owner decision 10): flagged "Missed a round". During play a short card
   * still ranks below the complete ones but is not flagged: it may yet play the round (`sampleNote` gives its pace instead).
   */
  missed: boolean;
  state: ChQRowState;
  /** A place the coach has saved while selection is closed, before the squad is confirmed. Coach only: a player's data never carries it. */
  saved?: boolean;
  rounds: ChQRound[];
  /**
   * F-06: the rounds that count toward to par and strokes. Equal to `played` unless the qualifier counts each player's
   * best N and this player has more than N in; then the rest are `dropped` (their ids) and still drawn, marked.
   */
  counting?: number;
  dropped?: string[];
}

export interface ChQSelection {
  playerId: string;
  type: 'top_score' | 'coach_pick';
  /** Coach only (D-33); always null in a player's data. */
  reasoning: string | null;
}

export interface ChQBoard {
  /** The field, ranked: what the cut lines count. */
  rows: ChQRow[];
  unscored: ChQRow[];
  /** Out of the field (WD, DQ, left the team), below it: scored ones in the board's order, then the rest by name. Left out, none. */
  out?: ChQRow[];
  /** Q4: rounds the field still owes (best N when it counts, every round otherwise). Left out, unknown. */
  owed?: number;
  /** Q3: the standings are final (a short card ranks below full ones). Left out, final. */
  final?: boolean;
  /** Places decided on score: squad size minus coach's picks. */
  topScore: number;
  squad: number;
  submitted: number;
  /**
   * Round numbers whose scores mix 9-hole and 18-hole cards (owner, 2026-10-31: a 9-hole round counts as its round, and
   * the board says when one round compares unlike cards). Left out, none do.
   */
  mixed?: ChQMixedRound[];
  /** The tie rule the board was ranked by (F-04); the standings state it. */
  tieRule: QualifierTieRule;
  /** F-06: the best-N rule the board was ranked by; left out, every round counts. */
  countBest?: number;
}

export interface ChQMixedRound {
  number: number;
  nine: number;
  full: number;
}

/** The rounds whose cards are not all one length, in round order. A card with no length on it reads as 18 holes. */
export function mixedLengthRounds(rounds: ReadonlyArray<Pick<ChQRound, 'number' | 'holesPlayed' | 'total'>>): ChQMixedRound[] {
  const by = new Map<number, { nine: number; full: number }>();
  for (const r of rounds) {
    if (r.total == null) continue;
    const slot = by.get(r.number) ?? { nine: 0, full: 0 };
    if ((r.holesPlayed ?? 18) === 9) slot.nine += 1;
    else slot.full += 1;
    by.set(r.number, slot);
  }
  return [...by.entries()]
    .filter(([, s]) => s.nine > 0 && s.full > 0)
    .sort(([a], [b]) => a - b)
    .map(([number, s]) => ({ number, ...s }));
}

/** A course as a round or the plan names it. */
interface ChQCourseRef {
  id: string | null;
  name: string;
}

/** A round number with a card from a course other than its own. `set` is the planned course, null when the plan names none. */
export interface ChQOtherCourse {
  number: number;
  set: string | null;
  /** Who played where: with a planned course only the cards from elsewhere, with none every course in the round. */
  played: Array<{ course: string; names: string[] }>;
}

/** The same course: by the library id when both have one, else by the name. */
const sameCourse = (a: ChQCourseRef, b: ChQCourseRef) => (a.id && b.id ? a.id.toLowerCase() === b.id.toLowerCase() : namesMatch(a.name, b.name));

/**
 * The course a qualifier is on, for its head and facts: the one name when every round is there, "3 courses" when the rounds are
 * set for different ones. A round with no course of its own is on the qualifier's.
 */
export function courseFact(main: string | null, numRounds: number, plan: ReadonlyMap<number, { name: string }>): string | null {
  const names = new Map<string, string>();
  for (let n = 1; n <= numRounds; n++) {
    const name = (plan.get(n)?.name ?? main)?.trim();
    if (name) names.set(name.toLowerCase(), name);
  }
  if (names.size > 1) return plural(names.size, 'course');
  return [...names.values()][0] ?? main;
}

/**
 * The rounds whose cards come from the wrong course, in round order: a card from anywhere but the course the round is set for, or, with
 * no course set, cards from more than one course under one round number. A card with no course on it says nothing either way.
 */
export function otherCourseRounds(
  rounds: ReadonlyArray<Pick<ChQRound, 'number' | 'playerId' | 'course' | 'courseId' | 'total' | 'numbered'>>,
  plan: ReadonlyMap<number, ChQCourseRef>,
  nameOf: (playerId: string) => string | undefined,
): ChQOtherCourse[] {
  const by = new Map<number, Array<{ ref: ChQCourseRef; names: string[] }>>();
  for (const r of rounds) {
    const name = nameOf(r.playerId);
    if (r.total == null || !r.course || r.numbered === false || !name) continue;
    const ref = { id: r.courseId ?? null, name: r.course };
    const slot = by.get(r.number) ?? [];
    const seen = slot.find((x) => sameCourse(x.ref, ref));
    if (seen) seen.names.push(name);
    else slot.push({ ref, names: [name] });
    by.set(r.number, slot);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([number, slot]) => {
      const set = plan.get(number) ?? null;
      const off = set ? slot.filter((x) => !sameCourse(x.ref, set)) : slot.length > 1 ? slot : [];
      return off.length ? [{ number, set: set?.name ?? null, played: off.map((x) => ({ course: x.ref.name, names: x.names })) }] : [];
    });
}

/** The first scheduled round with no score in (the one a player plays next), or null when every round is in. */
export function nextRoundNumber(rounds: ReadonlyArray<{ number: number }>, numRounds: number): number | null {
  const played = new Set(rounds.map((r) => r.number));
  for (let n = 1; n <= numRounds; n++) if (!played.has(n)) return n;
  return null;
}

/** "T3", "4", or a dash for someone with no round in. */
export function positionLabel(row: Pick<ChQRow, 'position' | 'tied'>): string {
  if (row.position == null) return '—';
  return (row.tied ? 'T' : '') + row.position;
}

export function isFullRound(r: Pick<ChQRound, 'holesPlayed'>): boolean {
  return r.holesPlayed == null || r.holesPlayed >= 18;
}

/** A full round as the board counts it: one a slot, in the slot it counts in. */
export type CountedRound = ChQRound & { total: number; toPar: number };

/** The rounds of a row the board counts (`slottedRounds`, its own rule): a second card in the same slot is left out, and a round with no stored number takes the slot it fills. */
export function countedFull(row: Pick<ChQRow, 'rounds'>, numRounds: number): CountedRound[] {
  return slottedRounds(
    row.rounds.map((r) => ({ number: r.numbered === false ? null : r.number, total: r.total, toPar: r.toPar })),
    numRounds,
  )
    .map((s) => ({ ...row.rounds[s.index]!, number: s.slot }) as CountedRound)
    .filter(isFullRound)
    .sort((a, b) => a.number - b.number);
}

export function parseStatus(s: string | null | undefined): ChQStatus {
  return s === 'in_progress' || s === 'completed' ? s : 'upcoming';
}
export function parseSelectionState(s: string | null | undefined): ChQSelectionState {
  return s === 'scoring' || s === 'closed' || s === 'selected' ? s : 'open';
}

/** Fewer rounds in than the most anyone on the board has: the group decision 10 ranks below the complete cards. */
/** The rounds a row is ranked on: the counted ones (F-06 best N), else every scored round. */
const countingOf = (r: Pick<ChQRow, 'played' | 'counting'>) => r.counting ?? r.played;
/** Two totals can be measured in strokes only when both are known and the same number of rounds, and holes, counts in each. */
export const sameRounds = (a: Pick<ChQRow, 'toPar' | 'played' | 'counting' | 'holes'>, b: Pick<ChQRow, 'toPar' | 'played' | 'counting' | 'holes'>): boolean =>
  a.toPar != null && b.toPar != null && countingOf(a) === countingOf(b) && holesOf(a) === holesOf(b);
/** The holes a row's total is over. */
export const holesOf = (r: Pick<ChQRow, 'played' | 'counting' | 'holes'>): number => cardHoles({ played: countingOf(r), holes: r.holes });
const shortOf = (rows: ReadonlyArray<Pick<ChQRow, 'played' | 'counting'>>) => {
  const short = boardOrder(rows.map((r) => ({ played: countingOf(r) }))).short;
  return (r: Pick<ChQRow, 'played' | 'counting'>) => short({ played: countingOf(r) });
};

/**
 * Strokes by qualifier round (index 0 for round 1), from the rounds that count: the tie rule's countback reads it
 * (F-04). A round in no numbered slot has no place in the countback.
 */
function slotStrokes(rounds: readonly ChQRound[]): Array<number | null> {
  const out: Array<number | null> = [];
  for (const r of rounds) {
    if (r.total == null || r.toPar == null || r.numbered === false || r.number < 1) continue;
    if (out[r.number - 1] != null) continue;
    while (out.length < r.number) out.push(null);
    out[r.number - 1] = r.total;
  }
  return out;
}

/** The scored rows ranked, with positions and ties assigned (states left null; `missed` left false), and the unscored rows by name. */
function rankRows(
  entrants: ChQEntrant[],
  rounds: ChQRound[],
  tieRule: QualifierTieRule = 'coach',
  countBest: number | null = null,
  numRounds?: number,
  final = true,
): { scored: ChQRow[]; unscored: ChQRow[]; out: ChQRow[]; all: ChQRow[] } {
  const byPlayer = new Map<string, ChQRound[]>();
  for (const r of rounds) {
    const list = byPlayer.get(r.playerId) ?? [];
    list.push(r);
    byPlayer.set(r.playerId, list);
  }
  const cards = entrants.map((e) => {
    const rounds = (byPlayer.get(e.playerId) ?? []).slice().sort((a, b) => a.number - b.number);
    // A completed round without a total is unknown, not a free zero: it neither counts as played nor adds to the
    // sums, the same rule as the stored entry aggregate (updateQualifierEntryStats).
    // A total without a to-par is unknown too (it would otherwise count as even), and a second round in the same
    // qualifier round counts once: the first listed stands (audit §11.2, §11.3). A round with no stored number fills the
    // lowest free slot, so several never all count (Q16). The one rule, shared with the selection workspace (`slottedRounds`).
    const slots = slottedRounds(
      rounds.map((r) => ({ number: r.numbered === false ? null : r.number, total: r.total, toPar: r.toPar })),
      numRounds,
    );
    const slotOf = new Map(slots.map((s) => [rounds[s.index]!, s.slot]));
    return { e, rounds, slotOf, withScore: rounds.filter((r) => slotOf.has(r)) };
  });
  // The length most rounds of the players still in have: best N counts those first (`countedRoundIndexes`).
  const usual = usualRoundHoles(cards.flatMap((c) => (c.e.out ? [] : c.withScore.map((r) => roundHoles(r.holesPlayed)))));
  const all: RankedRow[] = cards.map(({ e, rounds, slotOf, withScore }) => {
    const full = withScore.filter(isFullRound);
    // F-06: a qualifier that counts each player's best N sums only those (the one helper, so the workspace drops the
    // same rounds). The average and the short-round count stay over every round played: they describe the golf.
    const keep = countedRoundIndexes(withScore.map((r) => ({ toPar: r.toPar as number, total: r.total as number, holes: roundHoles(r.holesPlayed) })), countBest, usual);
    const counts = keep.map((i) => withScore[i]!);
    const dropped = withScore.filter((_, i) => !keep.includes(i)).map((r) => r.id);
    const holes = counts.reduce((s, r) => s + roundHoles(r.holesPlayed), 0);
    const sum = (k: 'total' | 'toPar') => counts.reduce((s, r) => s + (r[k] ?? 0), 0);
    return {
      ...e,
      position: null,
      tied: false,
      played: withScore.length,
      toPar: withScore.length ? sum('toPar') : null,
      total: withScore.length ? sum('total') : null,
      avg: full.length ? full.reduce((s, r) => s + (r.total as number), 0) / full.length : null,
      shortRounds: withScore.length - full.length,
      ...(holes !== counts.length * 18 ? { holes } : {}),
      move: null,
      missed: false,
      state: null,
      rounds,
      ...(dropped.length ? { counting: counts.length, dropped } : {}),
      slotStrokes: slotStrokes(withScore.map((r) => ({ ...r, number: slotOf.get(r)!, numbered: true }))),
    };
  });
  const field = all.filter((r) => !r.out);
  const unscored = field.filter((r) => r.played === 0).sort((a, b) => a.name.localeCompare(b.name));
  // Owner decision 10 (B13.3): complete cards rank first, a card with fewer rounds than the most anyone has goes below them,
  // so a player who skipped a round never stands over one who played it. Ties are only within a group. The flag waits for the
  // event to end (`buildBoard`).
  // The order is the one order (ranking.ts rankStandings): the workspace, Confirm squad, Fairway and Ask place with it too.
  const scored = rankStandings(
    field.filter((r) => r.played > 0),
    standingKey,
    tieRule,
    final,
  ).map((p) => Object.assign(p.item, { position: p.position, tied: p.tied }));
  // Out of the field: no position, their rounds kept; scored ones in the board's order, then the rest by name.
  const outScored = rankStandings(all.filter((r) => r.out && r.played > 0), standingKey, tieRule, final).map((p) => p.item);
  const out = [...outScored, ...all.filter((r) => r.out && r.played === 0).sort((a, b) => a.name.localeCompare(b.name))];
  for (const r of all) delete (r as Partial<RankedRow>).slotStrokes;
  return { scored, unscored, out, all };
}

type RankedRow = ChQRow & { slotStrokes: Array<number | null> };
const standingKey = (r: ChQRow) => ({ toPar: r.toPar as number, total: r.total as number, played: countingOf(r), holes: r.holes, name: r.name, rounds: (r as RankedRow).slotStrokes });

/** A counted round: it has a total and a to-par (the rule `rankRows` applies). */
const counted = (r: ChQRound) => r.total != null && r.toPar != null;

/**
 * The fewest rounds a player needs in before the board frames them as on the Bubble (P009-C2, owner 2026-10-08): at
 * least half the scheduled rounds, rounded up (1 of 1, 1 of 2, 2 of 3, 2 of 4, 3 of 5). One round of three is too thin a
 * sample to call a player contending; the ranking rule itself does not change.
 */
export function bubbleMinRounds(numRounds: number): number {
  return Math.max(1, Math.ceil(Math.max(0, numRounds) / 2));
}

/**
 * Places gained (positive) or lost (negative) since the previous round (P009-A1): each row's position against the
 * board as it stood with every round of the latest round number left out. Null for a player who wasn't ranked then,
 * or when there is no earlier round to compare with. Never a refresh-to-refresh delta.
 */
function movement(entrants: ChQEntrant[], rounds: ChQRound[], scored: ChQRow[], tieRule: QualifierTieRule, countBest: number | null, numRounds: number | undefined, final: boolean): void {
  const latest = rounds.filter(counted).reduce((m, r) => Math.max(m, r.number), 0);
  if (latest < 2) return;
  const before = rankRows(entrants, rounds.filter((r) => r.number < latest), tieRule, countBest, numRounds, final).scored;
  const was = new Map(before.map((r) => [r.playerId, r.position]));
  for (const row of scored) {
    const p = was.get(row.playerId);
    row.move = p != null && row.position != null ? p - row.position : null;
  }
}

/**
 * The leaderboard: entrants ranked, positions and ties assigned, and each
 * row's state against the cut lines. Rounds from players who aren't entered
 * are ignored.
 */
export function buildBoard(input: {
  entrants: ChQEntrant[];
  rounds: ChQRound[];
  squad: number;
  picks: number;
  status: ChQStatus;
  selectionState: ChQSelectionState;
  selections: ChQSelection[] | null;
  /**
   * The places saved while selection is closed: the coach's board marks them "Picked, not confirmed". A squad reopened
   * after a confirm still holds its places on score (`top_score`), which nobody picked: those are marked only at a tie.
   */
  saved?: readonly Pick<ChQSelection, 'playerId' | 'type'>[];
  /**
   * The rounds scheduled. With it, a player is on the Bubble only with at least `bubbleMinRounds` rounds in (P009-C2).
   * Every Clubhouse caller passes it; a caller without it (an older test of the shared ranking) gets the ungated state.
   */
  numRounds?: number;
  /**
   * How players level on to par and strokes are separated (F-04, `readQualifierRules`): `last_round` by the lower last
   * round, then the round before; `coach` (a qualifier with no stored rule, and the default) separates nobody. The server's
   * selection workspace ranks with the same rule, so the board shows what confirm writes.
   */
  tieRule?: QualifierTieRule;
  /** F-06 (`readQualifierRules`): count each player's best N rounds. Left out or null, every round counts. */
  countBest?: number | null;
}): ChQBoard {
  const tieRule = input.tieRule ?? 'coach';
  const countBest = input.countBest ?? null;
  // Q3: final once the qualifier is completed or selection is closed; before, cards are compared like with like.
  const final = standingsFinal(input.status, input.selectionState);
  const { scored, unscored, out, all } = rankRows(input.entrants, input.rounds, tieRule, countBest, input.numRounds, final);
  movement(input.entrants, input.rounds, scored, tieRule, countBest, input.numRounds, final);

  const squad = Math.max(0, input.squad);
  const topScore = Math.max(0, squad - Math.max(0, input.picks));
  const minBubble = input.numRounds != null ? bubbleMinRounds(input.numRounds) : 0;
  const confirmed = input.selectionState === 'selected' && input.selections ? new Map(input.selections.map((s) => [s.playerId, s.type])) : null;
  // Q-114 (owner, 2026-10-01): players level with both the last place on score and the next player share a "Tie at
  // cut" until the coach chooses in Manage selections; name order no longer decides it.
  const cutRow = topScore > 0 ? scored[topScore - 1] : undefined;
  const short = shortOf(scored);
  // Level is what the one order says: the same position (rankStandings gives one only inside a group).
  const level = (a: ChQRow, b: ChQRow) => a.position === b.position;
  const tieAtCut = !!cutRow && !!scored[topScore] && level(cutRow, scored[topScore]!);
  const tied = (row: ChQRow) => tieAtCut && level(row, cutRow!);
  const placeOnSquad = (id: string): ChQRowState => (confirmed?.get(id) === 'coach_pick' ? 'pick' : confirmed?.has(id) ? 'selected' : null);
  // The coach can place a player with no round in (an exempt one), so the confirmed squad reaches these rows too.
  if (confirmed) for (const row of unscored) row.state = placeOnSquad(row.playerId);
  scored.forEach((row, i) => {
    // "Missed a round" only once the event is complete: during play a short card may still play the round (decision 10).
    row.missed = input.status === 'completed' && short(row);
    if (confirmed) row.state = placeOnSquad(row.playerId);
    else if (tied(row)) row.state = 'tie';
    else if (input.status === 'completed') row.state = i < topScore ? 'qualified' : null;
    // The Bubble is inside the squad: the places below the line on score, down to the travel cut (production's tiers
    // and DESIGN.md). The first player out was marked too until 2026-10-17, below the travel cut the board draws.
    else row.state = i < topScore ? 'qualifying' : i < squad && row.played >= minBubble ? 'bubble' : null;
  });

  // A place on score needs no mark of its own; a pick, an exempt player and a settled tie do, until the squad is confirmed.
  if (input.saved?.length && input.selectionState === 'closed') {
    const held = new Map(input.saved.map((s) => [s.playerId, s.type]));
    for (const row of [...scored, ...unscored]) {
      const type = held.get(row.playerId);
      if (row.state !== 'qualified' && (type === 'coach_pick' || (type && row.state === 'tie'))) row.saved = true;
    }
  }

  const mixed = mixedLengthRounds(input.rounds);
  // Q4: the field's rounds still owed, best N when it counts; a player out of the field owes none.
  const owed = input.numRounds != null ? [...scored, ...unscored].reduce((s, r) => s + roundsOwed(r.played, input.numRounds!, countBest), 0) : undefined;
  return {
    rows: scored,
    unscored,
    ...(out.length ? { out } : {}),
    topScore,
    squad,
    submitted: all.reduce((s, r) => s + r.played, 0),
    ...(mixed.length ? { mixed } : {}),
    tieRule,
    ...(countBest != null ? { countBest } : {}),
    ...(owed !== undefined ? { owed } : {}),
    final,
  };
}

/**
 * Whose place on score changes the moment a step closes the standings, by name. Until then cards are compared like with
 * like; once closed, a card a round short goes below every full card (Q3), so a place can change hands with no golf played.
 * The question before the step says so.
 */
export interface ChQClosingMoves {
  gain: string[];
  lose: string[];
  /** On score now, level at the cut then: the coach chooses. */
  tied: string[];
  /** Selection only: the exempt players who take a coach's pick as it closes. */
  exempt?: string[];
  /** Players whose card is short of holes (a nine-hole round among 18s), so it goes below the full ones: the coach checks them first. */
  nine?: string[];
}

/** The moves between the board as it stands and the same rounds ranked as closed. */
export function movesAtClose(now: ChQBoard, then: ChQBoard): ChQClosingMoves {
  const placed = (r: ChQBoard['rows'][number]) => r.state === 'qualified' || r.state === 'qualifying';
  const onScore = new Set(now.rows.filter(placed).map((r) => r.playerId));
  const moves: ChQClosingMoves = { gain: [], lose: [], tied: [] };
  for (const r of then.rows) {
    const had = onScore.has(r.playerId);
    const has = placed(r);
    if (has && !had) moves.gain.push(r.name);
    else if (had && r.state === 'tie') moves.tied.push(r.name);
    else if (had && !has) moves.lose.push(r.name);
  }
  const nine = now.mixed ? now.rows.filter((r) => r.holes != null).map((r) => r.name) : [];
  return nine.length ? { ...moves, nine } : moves;
}

/** "Ana", "Ana and Bea", "Ana, Bea and Cy". */
const nameList = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "Ana and Bea", "Ana, Bea and 3 others". */
const fewNames = (names: readonly string[]): string => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : nameList(names));

/** Where a round's cards came from, in words: "Round 2 is set for Finley GC. Mia played Hope Valley CC." */
export function otherCourseText(o: ChQOtherCourse): string {
  const who = o.played.map((p) => `${fewNames(p.names.map(firstName))} played ${tidyCourseName(p.course)}`);
  return o.set ? `Round ${o.number} is set for ${tidyCourseName(o.set)}. ${nameList(who)}.` : `Round ${o.number}: ${nameList(who)}.`;
}

/** What closing does to the places, one sentence a move; empty when every place stays where it is. */
export function closingMovesText(moves: ChQClosingMoves | null | undefined): string[] {
  if (!moves) return [];
  const { gain, lose, tied, exempt = [], nine = [] } = moves;
  return [
    lose.length ? `${nameList(lose)} ${lose.length > 1 ? 'drop' : 'drops'} out of the places on score.` : '',
    gain.length ? `${nameList(gain)} ${gain.length > 1 ? 'move' : 'moves'} into the places on score.` : '',
    tied.length ? `${nameList(tied)} ${tied.length > 1 ? 'end level at the cut, so those places are' : 'ends level at the cut, so that place is'} yours to give.` : '',
    exempt.length ? `${nameList(exempt)} ${exempt.length > 1 ? 'are exempt, so each takes' : 'is exempt, so takes'} a coach’s pick.` : '',
    nine.length ? `${nameList(nine)} ${nine.length > 1 ? 'have nine-hole cards' : 'has a nine-hole card'}, ranked below the full ones. Check ${nine.length > 1 ? 'those cards' : 'that card'} first.` : '',
  ].filter(Boolean);
}

/**
 * A player's form, for the coach choosing a pick: 18-hole rounds, practice left out, as the roster's average reads them.
 */
export interface ChQForm {
  /** The newest three totals, newest first. */
  last: number[];
  /** The season's average and the rounds behind it; null with none since 1 August. */
  avg: number | null;
  avgRounds: number;
  /** All time at each of the qualifier's courses. */
  courses: Array<{ name: string; avg: number | null; rounds: number }>;
}

/** The form in one line: "Last 3: 74, 71, 78 · Season average 74.6 · Finley GC: 75.5 over 2 rounds". */
export function formText(form: ChQForm): string {
  if (!form.last.length) return 'No 18-hole rounds in yet';
  const seen = form.courses.filter((c) => c.avg != null);
  const only = form.courses.length === 1 ? form.courses[0]! : null;
  return [
    `${form.last.length > 1 ? `Last ${form.last.length}` : 'Last round'}: ${form.last.join(', ')}`,
    form.avg != null ? `Season average ${formatAvg(form.avg)}` : 'No rounds this season',
    ...seen.map((c) => `${c.name}: ${formatAvg(c.avg)} over ${plural(c.rounds, 'round')}`),
    only && !seen.length ? `No rounds at ${only.name}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** One line on the board measured from the viewer's row (row 74, "you vs the line"). */
export interface ChQLineGap {
  line: 'score' | 'travel';
  label: 'Top-score line' | 'Travel cut';
  /** The viewer is above the line. */
  inside: boolean;
  /**
   * The viewer shares the board's "Tied at the line" at the top-score line (Q-114): level on to par and total strokes with the
   * last place on score and the next player, so neither side of the line is theirs until the coach chooses.
   */
  tie: boolean;
  /**
   * Before confirm, the viewer is below the top-score line but above the travel cut: those places are the coach's picks,
   * not ranked places, so the viewer is neither inside nor outside the travel cut (review of #2361; selectionOutcomeFor).
   */
  picks: boolean;
  /** The row on the far side of the line the viewer is measured against: the first below it, or the last above it. */
  against: ChQRow;
  /**
   * Strokes to par between the two, or null when they have played a different number of rounds: a total over two rounds
   * set against one over three is not a gap anyone can close or keep (the A1 honesty rule), so it is not given.
   */
  strokes: number | null;
  /**
   * While play is on, the player across the line is finished and the viewer is not: the score to par over the viewer's rounds left
   * that ends a stroke ahead of them. Left out when there is no such number to give.
   */
  need?: { toPar: number; left: number };
}

/**
 * Where the squad stands for the card: `open` until the coach confirms, `confirmed` once the selections are in, and
 * `unknown` when they were confirmed but the selections didn't load (the loader's null), so nothing is said on a guess.
 */
export type ChQViewerSelection = 'open' | 'confirmed' | 'unknown';

export function viewerSelection(selectionState: ChQSelectionState, selections: readonly unknown[] | null): ChQViewerSelection {
  return selectionState !== 'selected' ? 'open' : selections ? 'confirmed' : 'unknown';
}

/**
 * After confirm the squad, not the lines, says where the viewer stands, by the rule the player's notice uses
 * (selectionOutcomeFor, lib/coachhelm/v3/qualifying/player-notify.ts): picked is selected, on score or as the coach's
 * pick; a ranked player who wasn't picked is not selected. An entrant with no score has no row, so no card (its
 * `not_scored`). Copied rather than imported: that module sends email and push, and this one ships to the browser.
 */
export type ChQViewerOutcome = 'selected' | 'pick' | 'not_selected';

/**
 * The viewer on the board, wherever they are: ranked, with no round in yet, or out of the field. One lookup, so a player with no
 * place still finds their own card, line and list entry.
 */
export function findViewer(b: Pick<ChQBoard, 'rows'> & Partial<Pick<ChQBoard, 'unscored' | 'out'>>, viewerId: string | null | undefined): ChQRow | null {
  if (!viewerId) return null;
  return [...b.rows, ...(b.unscored ?? []), ...(b.out ?? [])].find((r) => r.playerId === viewerId) ?? null;
}

/**
 * The viewer against the board's lines (row 74): where the top-score line and the travel cut sit relative to their
 * row, and by how many strokes. Read from the board's own order and the indices it draws its lines at (the phone and
 * desktop boards draw the top-score line before row `topScore` and the travel cut before row `squad`), never a sort of
 * its own, so it follows the board's ranking rule wherever that goes (decision 10, row 115). A viewer in the board's
 * "Tied at the line" is level at the top-score line, not inside or outside it (Q-114).
 *
 * Once the squad is confirmed the lines decide nothing: the card gives the outcome instead, and no line, so a picked
 * player is never "Outside" and an unpicked one never "Inside". Null when the viewer has no ranked row, when the squad
 * was confirmed but its selections didn't load, or, before confirm, when the board draws no line.
 */
export function viewerVsLines(
  b: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'> & Partial<Pick<ChQBoard, 'final' | 'countBest'>>,
  viewerId: string | null | undefined,
  selection: ChQViewerSelection,
  numRounds?: number,
): { me: ChQRow; gaps: ChQLineGap[]; outcome: ChQViewerOutcome | null } | null {
  if (!viewerId || selection === 'unknown') return null;
  const i = b.rows.findIndex((r) => r.playerId === viewerId);
  const me = b.rows[i];
  if (!me) return null;
  if (selection === 'confirmed') {
    return { me, gaps: [], outcome: me.state === 'pick' ? 'pick' : me.state === 'selected' ? 'selected' : 'not_selected' };
  }
  const lines: Array<[ChQLineGap['line'], number, ChQLineGap['label']]> = [['score', b.topScore, 'Top-score line']];
  if (b.squad !== b.topScore) lines.push(['travel', b.squad, 'Travel cut']);
  const gaps: ChQLineGap[] = [];
  for (const [line, cut, label] of lines) {
    if (cut <= 0 || cut >= b.rows.length) continue;
    const inside = i < cut;
    const against = b.rows[inside ? cut : cut - 1]!;
    const comparable = sameRounds(me, against);
    const picks = line === 'travel' && inside && i >= b.topScore;
    const tie = line === 'score' && me.state === 'tie';
    const need = b.final === false && !tie && !picks ? scoreNeeded(me, against, numRounds, b.countBest) : null;
    gaps.push({ line, label, inside: inside && !picks, tie, picks, against, strokes: comparable ? Math.abs(me.toPar! - against.toPar!) : null, ...(need ? { need } : {}) });
  }
  return gaps.length ? { me, gaps, outcome: null } : null;
}

/**
 * The score to par over the viewer's rounds left that ends one stroke ahead of a player who is finished (level goes to total strokes,
 * so it is not promised). Null while that player still has a round to play, or the viewer has none. When only the best rounds count,
 * the number is exact for one round left, set beside the best of the rounds already in; with more left there is no single number.
 */
function scoreNeeded(me: ChQRow, against: ChQRow, numRounds: number | undefined, countBest: number | undefined): ChQLineGap['need'] | null {
  if (numRounds == null || me.toPar == null || against.toPar == null) return null;
  // A nine-hole card on either side: a score to par over whole rounds would set two lengths against each other.
  if (me.holes != null || against.holes != null) return null;
  const left = numRounds - me.played;
  if (left <= 0 || against.played < numRounds) return null;
  if (countBest == null) return { toPar: against.toPar - me.toPar - 1, left };
  if (left > 1 || me.toPar < against.toPar) return null;
  const best = me.rounds.flatMap((r) => (r.toPar == null ? [] : [r.toPar])).sort((x, y) => x - y);
  const kept = best.slice(0, countBest - 1).reduce((sum, n) => sum + n, 0);
  return { toPar: against.toPar - kept - 1, left };
}

/** A line gap in words: "Inside by 3 strokes. Eli is first below it." */
export function lineGapText(g: ChQLineGap, me: Pick<ChQRow, 'played'>, numRounds: number, first: (name: string) => string): string {
  const who = first(g.against.name);
  if (g.tie) return `Level with ${who} on to par and total strokes: your coach decides.`;
  if (g.picks) return 'In the coach’s pick places: your coach chooses who fills them.';
  const where = g.inside ? `${who} is first below it` : g.line === 'score' && g.against.state === 'tie' ? `${who} is level for the last place above it` : `${who} holds the last place above it`;
  if (g.need) {
    const score = g.need.toPar === 0 ? 'even par' : formatToPar(g.need.toPar);
    const when = g.need.left === 1 ? 'in your last round' : `over your last ${plural(g.need.left, 'round')}`;
    return g.inside
      ? `Inside. ${who} is first below, finished at ${formatToPar(g.against.toPar)}: ${score} or better ${when} keeps you ahead.`
      : `Outside. Shoot ${score} or better ${when} to pass ${who}, who is finished at ${formatToPar(g.against.toPar)}.`;
  }
  if (g.strokes == null && g.against.played === me.played) {
    return `${g.inside ? 'Inside' : 'Outside'}. Your rounds and ${who}’s cover different numbers of holes, so the gap isn’t comparable.`;
  }
  if (g.strokes == null) {
    return `${g.inside ? 'Inside' : 'Outside'}. ${who} has played ${g.against.played} of ${plural(numRounds, 'round')} to your ${me.played}, so the gap isn’t comparable yet.`;
  }
  if (g.strokes === 0) return `${g.inside ? 'Inside' : 'Outside'}, level with ${who} on to par: total strokes decide.`;
  return `${g.inside ? 'Inside' : 'Outside'} by ${plural(g.strokes, 'stroke')}. ${where}.`;
}

/** The confirmed squad in words, for the card (the player notice's outcome, STATE_LABEL's names). */
export function viewerOutcomeText(o: ChQViewerOutcome): { label: string; text: string } {
  if (o === 'not_selected') return { label: 'Not selected', text: 'You were not selected this time.' };
  return { label: STATE_LABEL[o === 'pick' ? 'pick' : 'selected'].label, text: 'You made the travel squad.' };
}

/**
 * The one order, as `buildBoard` places it (`rankStandings` in lib/coachhelm/v3/qualifying/ranking.ts): complete cards first
 * (owner decision 10), each group by `compareStandings`. One sentence for desktop and the phone.
 */
export const RANK_RULE = 'Complete cards rank first, by total to par, then total strokes; a card short of a round, or of nine holes, sits below them.';

/** Q3: the order while play is on, before the standings are final. */
export const RANK_RULE_LIVE = 'While play is on, players are compared like with like: to par per 18 holes, then strokes per 18. Once the qualifier is closed, a card short of a round, or of nine holes, sits below the complete ones.';

/** The order in a few words, for the line under the board's title: the same rule as the caption, by the same state. */
export function rankRuleShort(b: Pick<ChQBoard, 'final'>): string {
  return b.final === false ? 'To par per 18 holes while play is on' : 'Complete cards first, then total to par';
}

/** The caption under a board, the same words on desktop and the phone (row 75, CONS-37): the order, who qualifies, the bubble. */
export function boardCaption(b: Pick<ChQBoard, 'topScore' | 'tieRule' | 'countBest' | 'final'>, picks: number, numRounds: number, status: ChQStatus, coach = true): string {
  const best = countBestSentence(b.countBest ?? null, numRounds);
  return `${b.final === false ? RANK_RULE_LIVE : RANK_RULE}${best ? ` ${best}` : ''} ${tieRuleSentence(b.tieRule ?? 'coach', coach)} ${placesSentence(b.topScore, picks)}${bubbleNote(numRounds, status)}`;
}

/**
 * How the places are won, in one sentence: "Top 3 qualify on score; 2 coach’s picks." With every place a pick there is no
 * score line to speak of, so it says whose places they are and never "Top 0".
 */
export function placesSentence(topScore: number, picks: number): string {
  if (topScore <= 0) return picks <= 0 ? '' : picks === 1 ? 'The one place is the coach’s pick.' : `All ${picks} places are the coach’s picks.`;
  return `Top ${topScore} qualify on score${picks ? `; ${plural(picks, 'coach’s pick', 'coach’s picks')}` : ''}.`;
}

/** The same split as a fact's second line: "3 on score · 2 picks", or "All coach’s picks". */
export function placesSplit(topScore: number, picks: number): string {
  if (topScore <= 0 && picks > 0) return `${picks > 1 ? 'All coach’s' : 'Coach’s'} ${pluralWord(picks, 'pick')}`;
  return `${topScore} on score${picks ? ` · ${plural(picks, 'pick')}` : ''}`;
}

/** The words on the travel cut's line. Above it with every place a pick, nobody has made the trip by standing there. */
export function travelCutText(topScore: number, squad: number, short = false): string {
  if (topScore <= 0) return `Travel cut · ${plural(squad, 'place')}, coach’s ${pluralWord(squad, 'pick')}`;
  return short ? `Travel cut · top ${squad}` : `Travel cut · top ${squad} make the trip`;
}

/**
 * Rounds the field is due to play: those in plus those still owed, so a player who withdrew leaves nothing due and a best-of
 * qualifier asks only for the rounds that can count. Every round of every entrant until the board says what is owed.
 */
export function roundsDue(b: { submitted: number; owed?: number | null } | null | undefined, entrants: number, numRounds: number): number {
  return b?.owed != null ? b.submitted + b.owed : entrants * numRounds;
}

/** In the confirmed squad: on score, or as the coach's pick. ('qualified' is only the scores' word for a place, before the coach's.) */
export const isMade = (r: Pick<ChQRow, 'state'>): boolean => r.state === 'selected' || r.state === 'pick';

/**
 * The board once the coach confirms the squad: who made it, then everyone else, each in the board's order. Read from the
 * selections, never the lines, and a pick can have no round in, so the unplaced are grouped too. Null until then.
 */
export function squadGroups(b: Pick<ChQBoard, 'rows' | 'unscored'>, selection: ChQViewerSelection): { made: ChQRow[]; rest: ChQRow[] } | null {
  if (selection !== 'confirmed') return null;
  const field = [...b.rows, ...b.unscored];
  return { made: field.filter(isMade), rest: field.filter((r) => !isMade(r)) };
}

export function bubbleNote(numRounds: number, status: ChQStatus): string {
  const min = bubbleMinRounds(numRounds);
  return status === 'in_progress' && min > 1 ? ` The bubble needs ${min} of ${plural(numRounds, 'round')} in.` : '';
}

/**
 * The sample-size note (P009-C2): "1 of 3 rounds" on a ranked row with fewer rounds in than the most anyone has, so a total over one
 * round never reads as the same thing as a total over two; "Missed a round · 1 of 3 rounds" once the event is complete and the row
 * is flagged (`missed`, owner decision 10). "1 nine-hole round" when the
 * rounds are all in but one was shorter than the field's. Null when the row has kept pace.
 */
export function sampleNote(row: Pick<ChQRow, 'played' | 'missed' | 'holes' | 'shortRounds'>, board: Pick<ChQBoard, 'rows' | 'mixed'>, numRounds: number): string | null {
  if (row.played > 0 && !shortOf(board.rows)(row) && board.mixed && row.holes != null) return plural(row.shortRounds, 'nine-hole round');
  if (!(row.played > 0 && shortOf(board.rows)(row))) return null;
  const pace = `${row.played} of ${plural(numRounds, 'round')}`;
  return row.missed ? `Missed a round · ${pace}` : pace;
}

/**
 * Whether a re-read changed who stands where (P009-B1): the ranked players' order, compared with the order drawn
 * before. A first draw (no previous order) is not a change, and neither is a refresh that only moved scores.
 */
export function rankOrderChanged(prev: readonly string[] | null, next: readonly string[]): boolean {
  if (!prev) return false;
  return prev.length !== next.length || prev.some((id, i) => next[i] !== id);
}

/**
 * The day to hold a qualifier's end date against (P009-D3), for a server-side `now`: today on the team's clock
 * (`golf_team_settings.timezone`), so a qualifier reads as ended once its last day is over where the team plays (DF-P-12).
 * Without a zone it falls back to the calendar date where the day starts last (UTC−12), ended only once over everywhere.
 */
export function endDayFor(now: Date, tz?: string): string {
  if (tz) return isoDay(now, tz);
  return new Date(now.getTime() - 12 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * A qualifier still open after its end date (P009-D3): it reads Needs closing (a player: Not final yet) with what it waits on, never Live. Null while
 * it is not live, has no end date, the day is unknown, or its last day isn't over.
 */
export function endedLive(input: {
  status: ChQStatus;
  endDate: string | null;
  /** A one-day qualifier has no end date: its start date is its last day (audit 10 Dec 2026: Nov 20 and Nov 23 still read Upcoming). */
  startDate?: string | null;
  today: string | null | undefined;
  entrants: number;
  numRounds: number;
  submitted: number | null;
  /** Q4: the rounds the field still owes (`ChQBoard.owed`, best N when it counts). Given, it is the count; left out, every round is owed. */
  owed?: number | null;
}): { outstanding: number | null } | null {
  const last = input.endDate || input.startDate;
  if (input.status === 'completed' || !last || !input.today || input.today.slice(0, 10) <= last.slice(0, 10)) return null;
  // One that never started is past its last day too (coach audit, 13 Nov 2026: "Test Qualy", 17–19 Sep, still said Upcoming in
  // November). Nothing was played, so there is no count of rounds to wait on: it reads "Past last day".
  if (input.status === 'upcoming') return { outstanding: null };
  if (input.owed != null) return { outstanding: input.owed };
  return { outstanding: input.submitted == null ? null : Math.max(0, input.entrants * input.numRounds - input.submitted) };
}

/**
 * Who is a round short, by name and round ("Samanyu: no R3 posted", "Luke: no R2 or R3 posted"), for the question before a
 * qualifier past its last day is closed (coach audit, 13 Nov 2026: Laurel Valley waited weeks on one R3 that nothing named).
 * Only a card with some rounds in and some missing; a player with none posted is not "a round short".
 */
export function missingRounds(
  rows: ReadonlyArray<{ name: string; rounds: ReadonlyArray<{ number: number }>; out?: EntryOut }>,
  numRounds: number,
  countBest: number | null = null,
): string[] {
  return rows.flatMap((row) => {
    const have = new Set(row.rounds.map((r) => r.number));
    // Out of the field owes nothing; with best N counting, a player with N in owes nothing either (Q4).
    if (have.size === 0 || row.out || roundsOwed(have.size, numRounds, countBest) === 0) return [];
    const gone = Array.from({ length: numRounds }, (_, i) => i + 1).filter((n) => !have.has(n)).map((n) => `R${n}`);
    if (!gone.length) return [];
    const list = gone.length === 1 ? gone[0]! : `${gone.slice(0, -1).join(', ')} or ${gone.at(-1)!}`;
    return [`${firstName(row.name)}: no ${list} posted`];
  });
}

/**
 * What stands beside the state word (`stateOf`) of a qualifier past its last day and still open: "Waiting on 3 rounds", or "Past
 * last day" when nothing is outstanding or the count didn't load.
 *
 * That is the coach's: the coach can chase the rounds and close it. A player is told it waits on the coach (prod audit
 * 2026-11-15, N13P-51: "Waiting on 7 rounds" 45 days after the last day said nothing about whether they made the squad), but never
 * that it is closed: until the coach closes it, a round of theirs can still be played and sent in.
 */
export function endedLabel(e: { outstanding: number | null }, viewer: 'coach' | 'player' = 'coach'): string {
  if (viewer === 'player') return 'Waiting on your coach';
  return e.outstanding ? `Waiting on ${plural(e.outstanding, 'round')}` : 'Past last day';
}

/** A saved place before the squad is confirmed (`ChQRow.saved`), in words. */
export const SAVED_LABEL = 'Picked, not confirmed';

/**
 * The note on a completed qualifier (CH-09901). Closing stops new rounds, but a round already started can still be sent in, so
 * the order can still change: the standings are called final only once the coach has confirmed the squad.
 */
export function closedNote(coach: boolean, selectionState: ChQSelectionState): { lead: string; text: string } {
  if (coach) return { lead: 'Closed to new rounds.', text: 'Players can’t start a round in it until you reopen it. Rounds already started can still be sent in.' };
  if (selectionState === 'selected') return { lead: 'This qualifier is closed.', text: 'These are the final standings.' };
  return { lead: 'Closed.', text: 'Rounds already started can still be sent in, and the coach has not confirmed the team.' };
}

export const STATE_LABEL: Record<Exclude<ChQRowState, null>, { tone: 'positive' | 'warning' | 'accent'; label: string }> = {
  qualifying: { tone: 'positive', label: 'Qualifying' },
  bubble: { tone: 'warning', label: 'Bubble' },
  qualified: { tone: 'positive', label: 'Qualified' },
  selected: { tone: 'positive', label: 'Selected' },
  pick: { tone: 'accent', label: 'Coach’s pick' },
  tie: { tone: 'warning', label: 'Tied at the line' },
};

/** A qualifier's state for the shared words (lib/event-state): `today` is the viewer's day, as `endedLive` takes it. */
export function stateOf(q: { status: ChQStatus; startDate?: string | null; today?: string | null; ended: boolean }): ChEventState {
  return qualifierState({ status: q.status, ended: q.ended, startsToday: !!q.today && q.startDate?.slice(0, 10) === q.today.slice(0, 10) });
}

/**
 * The card's link words. W33 (preview walk, 11 Nov): a qualifier past its last day and still open sat in the list for
 * weeks as "View leaderboard" with nothing asking the coach to close it; for a coach (`closeDue`) the words say the job.
 */
export function ctaLabel(status: ChQStatus, closeDue = false): string {
  if (closeDue) return 'Review and close';
  return status === 'in_progress' ? 'View leaderboard' : status === 'completed' ? 'View results' : 'View details';
}

/** The list's lede, by who reads it. The list and its skeleton say the same sentence, so the skeleton's lines wrap where the page's do. */
export function listLede(coach: boolean): string {
  if (coach) return 'Rank players over counted rounds and pick who travels.';
  return 'Your team’s qualifiers, and where you stand in the ones you’re entered in.';
}

/**
 * Par for each round: the assigned tee's par, else the par every submitted
 * round in that slot agrees on (total minus to par), else unknown. The
 * qualifier has one par only when every round has the same one (D-33).
 */
export function roundPars(input: {
  numRounds: number;
  teePars: Map<number, number | null>;
  rounds: ChQRound[];
}): { byRound: Array<number | null>; single: number | null } {
  const byRound: Array<number | null> = [];
  for (let n = 1; n <= input.numRounds; n++) {
    const tee = input.teePars.get(n);
    if (tee != null) {
      byRound.push(tee);
      continue;
    }
    const seen = new Set(
      input.rounds
        .filter((r) => r.number === n && r.total != null && r.toPar != null && isFullRound(r))
        .map((r) => (r.total as number) - (r.toPar as number)),
    );
    byRound.push(seen.size === 1 ? [...seen][0]! : null);
  }
  const known = new Set(byRound);
  return { byRound, single: known.size === 1 && !known.has(null) ? byRound[0]! : null };
}

/** A round's par for the correction sheet (KB-1), and where it came from, so the sheet can say so. */
export interface ChQRoundPar {
  number: number;
  /** Null when it isn't known: no tee and the rounds don't agree, or the courses couldn't be read. */
  par: number | null;
  /** The assigned tee's par, or the par every submitted round in that slot agrees on (`roundPars`, D-33). */
  from: 'tee' | 'rounds' | null;
  course: string | null;
  teeName: string | null;
}

/**
 * Each round's par for Adjust a player (KB-1), through `roundPars` only: the tee's, else the rounds' agreed par, else
 * unknown. With the round courses or their tees unread (`unread`) every par is unknown: a tee that couldn't be read is
 * never stood in for by the rounds, so the sheet never works a to par out from a guess.
 */
export function adjustRoundPars(input: {
  numRounds: number;
  courses: ReadonlyArray<{ round_number: number; course_name: string | null; tee_id: string | null }>;
  tees: ReadonlyMap<string, { tee_name: string; total_par: number | null }>;
  rounds: ChQRound[];
  unread: boolean;
}): ChQRoundPar[] {
  const byNumber = new Map(input.courses.map((c) => [c.round_number, c]));
  const teeOf = (n: number) => {
    const id = byNumber.get(n)?.tee_id;
    return id ? (input.tees.get(id) ?? null) : null;
  };
  const pars = roundPars({
    numRounds: input.numRounds,
    teePars: new Map(Array.from({ length: input.numRounds }, (_, i) => [i + 1, teeOf(i + 1)?.total_par ?? null])),
    rounds: input.rounds,
  });
  return Array.from({ length: input.numRounds }, (_, i) => {
    const n = i + 1;
    const tee = teeOf(n);
    const par = input.unread ? null : (pars.byRound[i] ?? null);
    return {
      number: n,
      par,
      from: par == null ? null : tee?.total_par != null ? 'tee' : 'rounds',
      course: byNumber.get(n)?.course_name ?? null,
      teeName: tee?.tee_name ?? null,
    };
  });
}

// Built on first use, not when the module loads: the list's chunk evaluates in the first frame of a route switch (F-0010).
const DAY = { format: (d: Date) => zoneFormat('en-US', 'UTC', 'q-day', { month: 'short', day: 'numeric' }).format(d) };
const DAY_YEAR = { format: (d: Date) => zoneFormat('en-US', 'UTC', 'q-day-year', { month: 'short', day: 'numeric', year: 'numeric' }).format(d) };
const asDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`);

/** "Sep 22" for a calendar date. */
export function dayLabel(d: string): string {
  return DAY.format(asDate(d));
}
/**
 * "Sep 22 – Oct 1, 2026", the year said once; "Dec 28, 2026 – Jan 3, 2027" across a new year; one date when it starts
 * and ends the same day. Built by hand rather than with formatRange, whose spacing differs between engines.
 */
export function rangeLabel(start: string, end: string | null): string {
  if (!end || end === start) return DAY_YEAR.format(asDate(start));
  return `${yearOf(start) === yearOf(end) ? dayLabel(start) : DAY_YEAR.format(asDate(start))} – ${DAY_YEAR.format(asDate(end))}`;
}
/** "Sep 22 – Oct 1" without the year, for the facts strip; "Sep 25–29" inside one month, the month said once. */
export function shortRange(start: string, end: string | null): string {
  if (!end || end === start) return dayLabel(start);
  if (start.slice(0, 7) === end.slice(0, 7)) return `${dayLabel(start)}–${Number(end.slice(8, 10))}`;
  return `${dayLabel(start)} – ${dayLabel(end)}`;
}
export function yearOf(d: string): string {
  return d.slice(0, 4);
}


/** The form's lede, creating or editing. Its skeleton draws the same sentence, so the lines wrap alike. */
export const FORM_LEDE = 'Players enter rounds from their app. The leaderboard builds as they sign.';

/** The field and its rounds, as the edit form holds them to work out who a new ranking rule moves. */
export interface ChQRuleField {
  entrants: ChQEntrant[];
  rounds: ChQRound[];
  status: ChQStatus;
  selectionState: ChQSelectionState;
}
export interface ChQRankRule {
  tieRule: QualifierTieRule;
  countBest: number | null;
  numRounds: number;
}

/** Who changes place when the ranking goes from one rule to another, on the rounds already in, in the new order. */
export function ruleMoves(field: ChQRuleField, from: ChQRankRule, to: ChQRankRule): Array<{ playerId: string; name: string; was: string; now: string }> {
  // The squad and picks set the cut lines, never the order, so they play no part here.
  const rank = (rule: ChQRankRule) => buildBoard({ ...field, ...rule, squad: 0, picks: 0, selections: null }).rows;
  const was = new Map(rank(from).map((r) => [r.playerId, r]));
  return rank(to).flatMap((r) => {
    const before = was.get(r.playerId);
    if (!before || before.position == null || r.position == null || before.position === r.position) return [];
    return [{ playerId: r.playerId, name: r.name, was: positionLabel(before), now: positionLabel(r) }];
  });
}

/** "This moves 2 players: Ava Chen from 3 to 1 and Eli Reed from 1 to 2." More than four are counted after the fourth. */
export function ruleMovesText(moves: ReturnType<typeof ruleMoves>): string {
  if (moves.length === 0) return 'On the rounds in so far, this moves nobody.';
  const said = moves.slice(0, 4).map((m) => `${m.name} from ${m.was} to ${m.now}`);
  if (moves.length > 4) said.push(`${moves.length - 4} more`);
  const last = said.pop()!;
  return `This moves ${plural(moves.length, 'player')}: ${said.length ? `${said.join(', ')} and ` : ''}${last}.`;
}

/** The help under the form's first fields, shared with its skeleton so each help wraps where the form's does. */
export const FORM_HELP = {
  description: 'What players should expect: format and stakes.',
  endDate: 'For multi-day qualifiers.',
  rounds: 'How many rounds count. Players can’t enter more than this.',
} as const;

/** How many of the library's courses the course picker reads at a time. */
export const COURSES_READ = 50;

/** Manage selections' three steps, in order. */
export const STAGES = ['Standings', 'Coach’s picks', 'Squad confirmed'] as const;

/**
 * What Manage selections is waiting for, by stage (0 standings, 1 picks, 2 confirmed). Its skeleton draws the standings
 * stage's sentence, the commonest way in, so the note's lines wrap where the page's do.
 */
export function stageNoteText(
  stage: 0 | 1 | 2,
  o: { topN: number; picks: number; made?: number; reasons?: number; picksReady?: boolean; nobody?: boolean; tie?: number },
): string {
  // At stage 1 the note counts down (wave-6 #11): `picks` is the picks still to make, `made` those made, `reasons` those made without one.
  const { topN, picks, made = 0, reasons = 0, picksReady = false, nobody = false, tie = 0 } = o;
  if (stage === 1 && tie > 0) return `Players are level at the last place on score. Give ${plural(tie, 'more place', 'more places')} to confirm the squad.`;
  if (stage === 0) return `Start selecting when the standings are where you want them.${picks ? ` Then choose ${plural(picks, 'coach’s pick', 'coach’s picks')}, each with a reason.` : ''}${topN > 0 ? ` The top ${topN} on score are set when you confirm.` : ''}`;
  if (stage === 1) {
    if (nobody) return 'Nobody has a score in and no pick is made yet, so there is no squad to confirm.';
    if (picksReady) return 'Every pick is made. Confirm the squad to tell the players.';
    const missing = pluralWord(reasons, 'the missing reason', `the ${reasons} missing reasons`);
    if (!picks) return `Every pick is chosen. Add ${missing}, then confirm the squad.`;
    const what = made ? plural(picks, 'more coach’s pick', 'more coach’s picks') : plural(picks, 'coach’s pick', 'coach’s picks');
    return `Choose ${what}, ${picks === 1 ? 'with a reason' : 'each with a reason'}, to confirm the squad.${reasons ? ` Add ${missing} too.` : ''}`;
  }
  return 'The squad is confirmed, and every entrant has been told whether they made it.';
}

/** The form's rules, run before anything is sent. Each problem carries its catalog number. */
export interface ChQFormValues {
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  rounds: string;
  oneRoundAck: boolean;
  course: string;
  rules: string;
  squad: string;
  picks: string;
  playerIds: string[];
  /** How players level on to par and strokes are separated (F-04). A new qualifier starts on `last_round`. */
  tieRule: QualifierTieRule;
  /** F-06: count each player's best N rounds; null counts every round. */
  countBest: number | null;
  /**
   * F-06 (owner, 16 Nov 2026: "Exempt before, from coach picks"): entrants exempted before the qualifier, each with a
   * reason. Each takes one of the coach's picks when selection closes.
   */
  exempt: Array<{ playerId: string; reason: string }>;
}
export type ChQField = 'name' | 'startDate' | 'endDate' | 'rounds' | 'oneRoundAck' | 'countBest' | 'playerIds' | 'squad' | 'picks' | 'exempt';
export interface ChQProblem {
  field: ChQField;
  text: string;
  code: string;
}

/** Fields in reading order, so focus lands on the first problem on screen. */
export const FIELD_ORDER: ChQField[] = ['name', 'startDate', 'endDate', 'rounds', 'oneRoundAck', 'countBest', 'playerIds', 'squad', 'picks', 'exempt'];

export const SQUAD_MAX = 12;
export const ROUNDS_MAX = 50;

const wholeIn = (s: string, lo: number, hi: number) => /^\d+$/.test(s.trim()) && Number(s) >= lo && Number(s) <= hi;

/** The exemptions that still apply: an exempt player taken out of the qualifier is no longer exempt. */
export function enteredExempt(v: Pick<ChQFormValues, 'exempt' | 'playerIds'>): ChQFormValues['exempt'] {
  const entered = new Set(v.playerIds);
  return (v.exempt ?? []).filter((e) => entered.has(e.playerId)).map((e) => ({ playerId: e.playerId, reason: e.reason.trim() }));
}

export function validateForm(v: ChQFormValues, opts: { minRounds?: number } = {}): ChQProblem[] {
  const out: ChQProblem[] = [];
  if (!v.name.trim()) out.push({ field: 'name', text: 'Give the qualifier a name.', code: 'CH-09101' });
  if (!v.startDate) out.push({ field: 'startDate', text: 'Add a start date.', code: 'CH-09102' });
  if (v.endDate && v.startDate && v.endDate < v.startDate) out.push({ field: 'endDate', text: 'The end date is before the start date.', code: 'CH-09103' });
  const minRounds = opts.minRounds ?? 1;
  if (!wholeIn(v.rounds, 1, ROUNDS_MAX)) out.push({ field: 'rounds', text: `Rounds must be a whole number from 1 to ${ROUNDS_MAX}.`, code: 'CH-09105' });
  else if (Number(v.rounds) < minRounds) {
    out.push({ field: 'rounds', text: `Round ${minRounds} already has scores, so the qualifier needs at least ${plural(minRounds, 'round')}.`, code: 'CH-09105' });
  } else if (Number(v.rounds) === 1 && !v.oneRoundAck) {
    out.push({ field: 'oneRoundAck', text: 'Confirm that this qualifier is meant to have one round.', code: 'CH-09106' });
  }
  // F-06: best N has to drop at least one round; a qualifier cut to N rounds or fewer would count every round anyway.
  if (v.countBest != null && wholeIn(v.rounds, 1, ROUNDS_MAX) && v.countBest >= Number(v.rounds)) {
    out.push({ field: 'countBest', text: `Counting the best ${v.countBest} needs more than ${plural(v.countBest, 'round')}. Add rounds or count every round.`, code: 'CH-09180' });
  }
  if (!v.playerIds.length) out.push({ field: 'playerIds', text: 'Choose at least one player.', code: 'CH-09107' });
  if (!wholeIn(v.squad, 1, SQUAD_MAX)) out.push({ field: 'squad', text: `Squad size must be a whole number from 1 to ${SQUAD_MAX}.`, code: 'CH-09108' });
  else if (!wholeIn(v.picks, 0, Number(v.squad))) out.push({ field: 'picks', text: 'Coach’s picks must be a whole number no bigger than the squad.', code: 'CH-09109' });
  // F-06: an exempt player takes a coach's pick, so there are never more than the picks, and each says why (like a pick).
  const exempt = enteredExempt(v);
  if (exempt.length && wholeIn(v.picks, 0, SQUAD_MAX) && exempt.length > Number(v.picks)) {
    out.push({
      field: 'exempt',
      text: `An exempt player takes a coach’s pick: ${plural(exempt.length, 'player')} exempt, ${plural(Number(v.picks), 'pick')}. Add picks or exempt fewer.`,
      code: 'CH-09181',
    });
  } else if (exempt.some((e) => !e.reason.trim())) {
    out.push({ field: 'exempt', text: 'Give each exempt player a reason.', code: 'CH-09182' });
  }
  return out;
}

export { plural };

// ── Pairings for the next round (F-06) ──

export type ChQGroupSize = '3' | '4';

export interface ChQPairingGroup {
  /** Off first is 1. */
  order: number;
  players: Array<Pick<ChQRow, 'playerId' | 'name' | 'position' | 'tied' | 'toPar'>>;
}

export interface ChQPairings {
  /** The round the groups are for: the one after the latest round with a score. */
  round: number;
  groups: ChQPairingGroup[];
}

/**
 * Groups for the next round, drawn from the standings after round 1 or later (F-06): the leaders go off last, as at a
 * stroke-play event, so the last group holds the top of the board and players who haven't posted a score go off first.
 * Groups are as even as the field allows (ten in fours is 3, 3 and 4), the larger ones last. Null before any round is in,
 * once every round is in, or with fewer than two players to pair.
 */
export function nextRoundPairings(
  board: Pick<ChQBoard, 'rows' | 'unscored'>,
  numRounds: number,
  groupSize: number,
): ChQPairings | null {
  const latest = board.rows.reduce((m, r) => Math.max(m, ...r.rounds.filter(counted).map((rd) => rd.number)), 0);
  const round = latest + 1;
  if (latest < 1 || round > numRounds) return null;
  // Worst first: unscored, then the board from the bottom up.
  const field = [...board.unscored, ...board.rows.slice().reverse()];
  if (field.length < 2) return null;
  const size = Math.max(2, Math.floor(groupSize));
  const count = Math.ceil(field.length / size);
  const base = Math.floor(field.length / count);
  const larger = field.length % count;
  const groups: ChQPairingGroup[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const n = base + (i >= count - larger ? 1 : 0);
    const players = field
      .slice(at, at + n)
      .reverse()
      .map((r) => ({ playerId: r.playerId, name: r.name, position: r.position, tied: r.tied, toPar: r.toPar }));
    groups.push({ order: i + 1, players });
    at += n;
  }
  return { round, groups };
}
