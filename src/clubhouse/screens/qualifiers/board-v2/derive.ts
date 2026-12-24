import type { LiveLane } from '../../../live/model';
import { isOnCourse } from '../../../live/model';
import { formatFixed } from '../../../lib/format';
import { firstName } from '../../../lib/names';
import { plural, pluralWord } from '../../../lib/plural';
import { holesOf, isMade, sameRounds, type ChQBoard, type ChQRound, type ChQRow, type ChQSelectionState, type ChQStatus } from '../model';

/**
 * Zones + Race, the coach's phone board (docs/clubhouse/qualifier-leaderboard):
 * everything the board draws that is a number or a sentence, as pure functions of the board the loader already builds
 * (`buildBoard`) and the live lanes. Nothing here reads the network, the clock or storage; the screens call these and draw.
 */

/** A figure to one decimal, with a whole number left whole: 0.5, 1.5, 15. */
export function oneDecimal(n: number): string {
  const r = Math.round(Math.abs(n) * 10) / 10;
  return Number.isInteger(r) ? String(r) : formatFixed(r, 1);
}

/** To par per 18 holes: the pace a player is on, comparable between players with different rounds in, a nine-hole card included. Null with no round. */
export function perRound(row: Pick<ChQRow, 'toPar' | 'played' | 'counting' | 'holes'>): number | null {
  const n = holesOf(row) / 18;
  return row.toPar == null || n <= 0 ? null : row.toPar / n;
}

// ── Zones ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ChZoneId = 'inside' | 'tie' | 'bubble' | 'outside' | 'yet' | 'score' | 'waiting' | 'made' | 'missed';

export interface ChZone {
  id: ChZoneId;
  /** The pill's words (SPEC §6). */
  label: string;
  /** The caption at the pill's right. */
  caption: string;
  rows: ChQRow[];
}

const playersWord = (n: number) => plural(n, 'player');

/**
 * The board's rows in zones (SPEC §6). While the qualifier is on: Inside the line (the places won on score), Bubble (the
 * coach's picks, down to the travel cut; none when the squad has no picks), Outside, and Yet to post (no round in). Players
 * level at the last place on score (the 'tie' state, Q-114) share Tied at the line until the coach chooses. Once
 * it is completed the zones wait on the coach: On score (the places the scores settled) and everyone the coach can still
 * pick, or Below the line when there is no pick to make. Only a confirmed squad says who Made the team and who was Not selected. A
 * zone with nobody in it is left out.
 */
export function zonesOf(board: Pick<ChQBoard, 'rows' | 'unscored' | 'topScore' | 'squad'>, status: ChQStatus, selectionState: ChQSelectionState): ChZone[] {
  const { rows, unscored, topScore, squad } = board;
  const tie = rows.filter((r) => r.state === 'tie');
  const free = (list: ChQRow[]) => list.filter((r) => r.state !== 'tie');
  const above = free(rows.slice(0, topScore));
  const tied = { id: 'tie' as const, label: 'Tied at the line', caption: `${playersWord(tie.length)} for ${plural(topScore - above.length, 'spot')}`, rows: tie };
  if (status === 'completed' && selectionState !== 'selected') {
    const onScore = rows.filter((r) => r.state === 'qualified');
    const rest = [...free(rows).filter((r) => !onScore.includes(r)), ...unscored];
    const picks = Math.max(0, squad - topScore);
    // Picks the coach has saved but not confirmed: counted here and marked on their cards.
    const held = rest.filter((r) => r.saved).length;
    return [
      { id: 'score' as const, label: 'On score', caption: `${onScore.length} of ${plural(topScore, 'place')}`, rows: onScore },
      tied,
      picks > 0
        ? { id: 'waiting' as const, label: 'Waiting on your picks', caption: held ? `${held} of ${plural(picks, 'pick')} made, not confirmed` : `${plural(picks, 'pick')} to make`, rows: rest }
        : { id: 'outside' as const, label: 'Below the line', caption: playersWord(rest.length), rows: rest },
    ].filter((z) => z.rows.length > 0);
  }
  if (selectionState === 'selected') {
    // Confirmed: the squad says it, whatever the status, and no line is drawn through the names (cutBetween).
    // A player with no round in can hold a place too (exempt, or the coach's pick), so both lists are read.
    const field = [...rows, ...unscored];
    const made = field.filter(isMade);
    // The squad is confirmed but didn't load: nobody is told they made it or didn't on a guess.
    if (!made.length) return field.length ? [{ id: 'outside', label: 'Standings', caption: playersWord(field.length), rows: field }] : [];
    const missed = field.filter((r) => !made.includes(r));
    return [
      { id: 'made' as const, label: 'Made the team', caption: `${made.length} of ${squad}`, rows: made },
      { id: 'missed' as const, label: 'Not selected', caption: playersWord(missed.length), rows: missed },
    ].filter((z) => z.rows.length > 0);
  }
  const bubble = squad > topScore ? free(rows.slice(topScore, squad)) : [];
  const outside = free(rows.slice(Math.max(squad, topScore)));
  return [
    { id: 'inside' as const, label: 'Inside the line', caption: tie.length ? `${above.length} of ${topScore} on score` : `Top ${topScore} on score`, rows: above },
    tied,
    { id: 'bubble' as const, label: 'Bubble · coach’s pick', caption: topScore > 0 ? `Travel cut, top ${squad}` : `${plural(squad, 'place')}, coach’s ${pluralWord(squad, 'pick')}`, rows: bubble },
    { id: 'outside' as const, label: 'Outside', caption: playersWord(outside.length), rows: outside },
    { id: 'yet' as const, label: 'Yet to post', caption: playersWord(unscored.length), rows: unscored },
  ].filter((z) => z.rows.length > 0);
}

// ── Cut lines ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A sentence in pieces so the screen can set the names in bold without parsing strings (SPEC §6). */
export type ChSegment = { text: string; bold?: boolean };

/** "Jonah and Mia": first names joined, in board order. */
export function namesOf(rows: ReadonlyArray<Pick<ChQRow, 'name'>>): string {
  const names = rows.map((r) => firstName(r.name));
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The dashed line between the zones that count (SPEC §6), naming who holds the last spot and by how much.
 *  - Level at the cut (a row in the 'tie' state, Q-114): "Tied at the line".
 *  - Live: the gap is in to par a round, so players with different rounds in compare like with like: "Score line ·
 *    Jonah holds the last spot by 0.5 a round".
 *  - Completed: strokes to par between the last place on score and the next player: "Jonah and Mia hold the last spot
 *    by 15 shots". Players level on it are named together. Nobody has made it until the coach confirms.
 * Null once the squad is confirmed, since the names say who is in, and when there is no line to draw: no rows on one side, or no gap that can be said honestly.
 */
export function cutLine(board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'>, status: ChQStatus, selectionState: ChQSelectionState, line: 'score' | 'travel' = 'score'): ChSegment[] | null {
  // Confirmed: the squad says who is in, by name, so there is no line to hold.
  if (selectionState === 'selected') return null;
  const at = line === 'score' ? board.topScore : board.squad;
  const { rows } = board;
  if (at <= 0 || rows.length <= at - 1 || !rows[at - 1]) return null;
  const last = rows[at - 1]!;
  const next = rows[at];
  const label = line === 'score' ? 'Score line' : 'Travel cut';
  if (rows.slice(Math.max(0, at - 1), at + 1).some((r) => r.state === 'tie') && line === 'score') return [{ text: 'Tied at the line' }];
  if (!next) return null;
  if (status === 'completed') {
    if (last.toPar == null || next.toPar == null) return null;
    // A margin needs the same rounds on both cards; without them the line still names who holds the place.
    const shots = sameRounds(last, next) ? next.toPar - last.toPar : 0;
    const holders = rows.filter((r) => r.position != null && r.position === last.position && r.state === 'qualified');
    if (!holders.length) return null;
    const margin = shots > 0 ? ` by ${plural(shots, 'shot')}` : '';
    return [{ text: namesOf(holders), bold: true }, { text: ` ${holders.length > 1 ? 'hold' : 'holds'} the last spot${margin}` }];
  }
  const a = perRound(last);
  const b = perRound(next);
  if (a == null || b == null) return null;
  const gap = Math.round((b - a) * 10) / 10;
  if (gap <= 0) return null;
  return [
    { text: `${label} · ` },
    { text: firstName(last.name), bold: true },
    { text: ` holds the last spot by ${oneDecimal(gap)} a round` },
  ];
}

/**
 * The words under a card's to-par: "1.5 inside", "0.5 back", "15 shots back", "Tied" (SPEC §7). Null where the card says
 * nothing: no round, no line, no gap, or a closed board where the two played different rounds (the card's own line already
 * says "1 of 3 rounds").
 */
export function gapToLine(row: ChQRow, board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'>, status: ChQStatus): string | null {
  const index = board.rows.indexOf(row);
  if (index < 0 || board.topScore <= 0) return null;
  const pace = (gap: number, word: string) => (oneDecimal(gap) === '0' ? null : `${oneDecimal(gap)} ${word}`);
  const mine = perRound(row);
  if (mine == null) return null;
  if (row.state === 'tie') return 'Tied';
  if (status === 'completed') {
    const edge = board.rows[board.topScore - 1];
    if (!edge || !sameRounds(row, edge)) return null;
    const shots = Math.abs(row.toPar! - edge.toPar!);
    if (index < board.topScore) return shots === 0 ? null : `${plural(shots, 'shot')} inside`;
    return shots === 0 ? null : `${plural(shots, 'shot')} back`;
  }
  if (index < board.topScore) {
    const below = board.rows[board.topScore];
    const other = below ? perRound(below) : null;
    return other == null ? null : pace(other - mine, 'inside');
  }
  const edge = board.rows[board.topScore - 1];
  const other = edge ? perRound(edge) : null;
  return other == null ? null : pace(mine - other, 'back');
}

// ── Round dots and the fold ──────────────────────────────────────────────────────────────────────────────────────────

export type ChDot = 'filled' | 'live' | 'open';

/**
 * One dot a scheduled round (SPEC §7): filled when the player has a scored round in that slot, live for the round the
 * player is on the course in now, open otherwise. `liveRound` is the qualifier round number their lane is on.
 */
export function roundDots(row: Pick<ChQRow, 'rounds'>, numRounds: number, liveRound: number | null): ChDot[] {
  const done = new Set(row.rounds.filter((r) => r.total != null && r.toPar != null).map((r) => r.number));
  return Array.from({ length: Math.max(0, numRounds) }, (_, i) => {
    const n = i + 1;
    if (done.has(n)) return 'filled';
    return liveRound === n ? 'live' : 'open';
  });
}

export interface ChFoldRound {
  number: number;
  state: 'played' | 'live' | 'open';
  round: ChQRound | null;
}

/** The fold's rows, one per scheduled round in order, played ones carrying their round (SPEC §8). */
export function foldRounds(row: Pick<ChQRow, 'rounds'>, numRounds: number, liveRound: number | null): ChFoldRound[] {
  return roundDots(row, numRounds, liveRound).map((dot, i) => {
    const number = i + 1;
    const round = row.rounds.find((r) => r.number === number && r.total != null) ?? null;
    return { number, state: dot === 'filled' ? 'played' : dot === 'live' ? 'live' : 'open', round };
  });
}

export interface ChFoldStats {
  /** Strokes over the counted rounds. */
  total: number | null;
  /** Average strokes over the full rounds, one decimal. */
  average: number | null;
  /** To par a round, one decimal. */
  pace: number | null;
}

/** The fold's three tiles (SPEC §8): Total, Average and Pace. */
export function foldStats(row: Pick<ChQRow, 'total' | 'avg' | 'toPar' | 'played' | 'counting' | 'holes'>): ChFoldStats {
  const pace = perRound(row);
  return {
    total: row.total,
    average: row.avg == null ? null : Math.round(row.avg * 10) / 10,
    pace: pace == null ? null : Math.round(pace * 10) / 10,
  };
}

// ── Widgets ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ChLowRound {
  name: string;
  strokes: number;
  toPar: number;
  round: number;
}

/** The lowest 18-hole round on the board by to par, then strokes; the earlier round number, then board order, breaks a tie. Null with no full round. */
export function lowRound(board: Pick<ChQBoard, 'rows'>): ChLowRound | null {
  let best: ChLowRound | null = null;
  for (const row of board.rows) {
    for (const r of row.rounds) {
      if (r.total == null || r.toPar == null || (r.holesPlayed != null && r.holesPlayed < 18)) continue;
      const cand = { name: row.name, strokes: r.total, toPar: r.toPar, round: r.number };
      if (!best || cand.toPar < best.toPar || (cand.toPar === best.toPar && cand.strokes < best.strokes) || (cand.toPar === best.toPar && cand.strokes === best.strokes && cand.round < best.round)) best = cand;
    }
  }
  return best;
}

export interface ChClimb {
  name: string;
  places: number;
}

/** The biggest climb since the previous round: the row with the most places gained (`move`), board order on a tie. Null when nobody moved up. */
export function biggestClimb(board: Pick<ChQBoard, 'rows'>): ChClimb | null {
  let best: ChClimb | null = null;
  for (const r of board.rows) if (r.move != null && r.move > 0 && (!best || r.move > best.places)) best = { name: r.name, places: r.move };
  return best;
}

export interface ChImproved {
  name: string;
  /** Strokes dropped between two rounds in a row. */
  strokes: number;
  from: number;
  to: number;
}

/** The best round-to-round drop in strokes over consecutive rounds, among 18-hole rounds. Null when nobody dropped. */
export function bestImprovement(board: Pick<ChQBoard, 'rows'>): ChImproved | null {
  let best: ChImproved | null = null;
  for (const row of board.rows) {
    const full = row.rounds.filter((r) => r.total != null && (r.holesPlayed == null || r.holesPlayed >= 18)).sort((a, b) => a.number - b.number);
    for (let i = 1; i < full.length; i++) {
      const prev = full[i - 1]!;
      const cur = full[i]!;
      if (cur.number !== prev.number + 1) continue;
      const drop = prev.total! - cur.total!;
      if (drop > 0 && (!best || drop > best.strokes)) best = { name: row.name, strokes: drop, from: prev.number, to: cur.number };
    }
  }
  return best;
}

/** Strokes between first and second on the concluded board, or null when there is one scored row, a tie, an unknown, or different rounds played. */
export function wonBy(board: Pick<ChQBoard, 'rows'>): { name: string; shots: number } | null {
  const [a, b] = board.rows;
  if (!a || !b || !sameRounds(a, b)) return null;
  const shots = b.toPar! - a.toPar!;
  return shots > 0 ? { name: a.name, shots } : null;
}

/** Players on this qualifier's course now: lanes of this qualifier that report in the last ten minutes. */
export function onCourseNow(lanes: readonly LiveLane[], qualifierId: string, now: number): LiveLane[] {
  return lanes.filter((l) => l.qualifierId === qualifierId && l.roundType === 'qualifier' && isOnCourse(l, now));
}

export interface ChWidgets {
  kind: 'live' | 'concluded';
  /** Live: players on the course; concluded: the winner and margin. */
  first: { label: string; value: string; sub: string };
  second: { label: string; value: string; sub: string };
  third: { label: string; value: string; sub: string };
}

/** The number of players with a completed round on the board. */
const scoredCount = (board: Pick<ChQBoard, 'rows'>) => board.rows.filter((r) => r.played > 0).length;

/**
 * The three tiles under the header (SPEC §3). Hidden (null) until at least two players have a completed round. Live:
 * On course, Low round, Biggest climb. Concluded: Won by, Low round, Improved. A tile with nothing to say says so in
 * its sub line rather than leaving a hole.
 */
export function widgetsOf(board: Pick<ChQBoard, 'rows'>, status: ChQStatus, lanes: readonly LiveLane[], qualifierId: string, now: number): ChWidgets | null {
  if (scoredCount(board) < 2) return null;
  const low = lowRound(board);
  const lowTile = {
    label: 'Low round',
    value: low ? String(low.strokes) : '—',
    sub: low ? `${low.name.split(/\s+/)[0]} · R${low.round}` : 'No full round yet',
  };
  if (status === 'completed') {
    const won = wonBy(board);
    const [top, next] = board.rows;
    const noMargin = top && next && !sameRounds(top, next) ? 'Unequal rounds' : 'Tied at the top';
    const imp = bestImprovement(board);
    return {
      kind: 'concluded',
      first: { label: 'Won by', value: won ? String(won.shots) : '—', sub: won ? `${pluralWord(won.shots, 'shot')} · ${firstName(won.name)}` : noMargin },
      second: lowTile,
      third: { label: 'Improved', value: imp ? `−${imp.strokes}` : '—', sub: imp ? `${firstName(imp.name)} · R${imp.from} to R${imp.to}` : 'No drops yet' },
    };
  }
  const course = onCourseNow(lanes, qualifierId, now);
  const climb = biggestClimb(board);
  return {
    kind: 'live',
    first: { label: 'On course', value: String(course.length), sub: course.length ? course.slice(0, 2).map((l) => l.name.split(/\s+/)[0]).join(', ') : 'Nobody out now' },
    second: lowTile,
    third: { label: 'Biggest climb', value: climb ? `↑${climb.places}` : '—', sub: climb ? climb.name.split(/\s+/)[0]! : 'Nobody moved up' },
  };
}

// ── Insights ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ChInsightKind = 'climb' | 'drop' | 'live' | 'done' | 'info';

export interface ChInsight {
  kind: ChInsightKind;
  segments: ChSegment[];
}

/**
 * The sentences in the Insights card (SPEC §5), most telling first. The first is always shown; the rest fold.
 *  - done: the qualifier is over and has a winner; or every entrant has posted every round.
 *  - live: players are on the course now.
 *  - climb / drop: the biggest places gained and lost since the previous round.
 *  - info: the first round is in.
 */
export function insightsOf(
  board: Pick<ChQBoard, 'rows' | 'unscored' | 'topScore'>,
  status: ChQStatus,
  numRounds: number,
  lanes: readonly LiveLane[],
  qualifierId: string,
  now: number,
): ChInsight[] {
  const out: ChInsight[] = [];
  const scored = board.rows.filter((r) => r.played > 0);
  if (status === 'completed') {
    const won = wonBy(board);
    const tops = board.rows.filter((r) => r.position === 1);
    const top = tops[0];
    if (top && top.toPar != null) {
      out.push({
        kind: 'done',
        segments: tops.length > 1 ? [{ text: namesOf(tops), bold: true }, { text: ' finished level in first place.' }] : [{ text: top.name, bold: true }, { text: won ? ` won by ${plural(won.shots, 'shot')}.` : ' finished first.' }],
      });
    }
  } else if (scored.length === 1 && scored[0]!.total != null) {
    out.push({ kind: 'info', segments: [{ text: scored[0]!.name, bold: true }, { text: ` posted the first round, a ${scored[0]!.total}.` }] });
  }
  const course = status === 'completed' ? [] : onCourseNow(lanes, qualifierId, now);
  if (course.length) {
    out.push({ kind: 'live', segments: [{ text: `${course.length} on the course now.` }] });
  }
  const climb = biggestClimb(board);
  if (climb) out.push({ kind: 'climb', segments: [{ text: climb.name, bold: true }, { text: ` climbed ${plural(climb.places, 'place')}.` }] });
  const drop = board.rows.reduce<{ name: string; places: number } | null>((best, r) => (r.move != null && r.move < 0 && (!best || -r.move > best.places) ? { name: r.name, places: -r.move } : best), null);
  if (drop) out.push({ kind: 'drop', segments: [{ text: drop.name, bold: true }, { text: ` dropped ${plural(drop.places, 'place')}.` }] });
  const everyone = board.rows.length + board.unscored.length;
  if (status !== 'completed' && everyone > 0 && numRounds > 0 && board.unscored.length === 0 && board.rows.every((r) => r.played >= numRounds)) {
    out.push({ kind: 'done', segments: [{ text: 'Every player has posted every round.' }] });
  }
  return out;
}

// ── Race plot ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ChRaceDot {
  playerId: string;
  initials: string;
  /** Average to par a round, clamped to the axis. */
  x: number;
  zone: 'inside' | 'bubble' | 'outside';
  live: boolean;
}

export interface ChRace {
  axis: { min: number; max: number };
  dots: ChRaceDot[];
  /** The score line: the last place on score's average to par a round, or null. */
  scoreLine: number | null;
  /** The travel cut: the last squad place's average, or null when it is the score line. */
  travelCut: number | null;
}

export const RACE_AXIS = { min: -2, max: 8 } as const;

export const initialsOf = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();

/** The "Pace to the line" plot (SPEC §4): where each scored player stands in average to par a round, against the lines. */
export function raceOf(board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'>, liveIds: ReadonlySet<string>): ChRace {
  const clamp = (x: number) => Math.min(RACE_AXIS.max, Math.max(RACE_AXIS.min, x));
  const dots: ChRaceDot[] = [];
  board.rows.forEach((row, i) => {
    const x = perRound(row);
    if (x == null) return;
    dots.push({ playerId: row.playerId, initials: initialsOf(row.name), x: clamp(Math.round(x * 100) / 100), zone: row.state === 'tie' ? 'bubble' : i < board.topScore ? 'inside' : i < board.squad ? 'bubble' : 'outside', live: liveIds.has(row.playerId) });
  });
  const at = (n: number) => (n > 0 && board.rows[n - 1] ? perRound(board.rows[n - 1]!) : null);
  const score = at(board.topScore);
  const travel = board.squad > board.topScore ? at(board.squad) : null;
  return { axis: { ...RACE_AXIS }, dots, scoreLine: score == null ? null : clamp(score), travelCut: travel == null ? null : clamp(travel) };
}

// ── Board states (STATES.md) ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Which of STATES.md's boards the coach sees, from the loader's own answers. `field` and `scores` are the error card
 * (the entries or the rounds read failed, so no order is drawn); `empty` is a qualifier with no completed round;
 * `first` is a live one with exactly one player on the board; `concluded` is a closed one; `live` is everything else.
 * Loading is the route's skeleton and offline and paused are the feed's, laid over whichever of these is drawn.
 */
export type ChBoardState = 'field' | 'scores' | 'empty' | 'first' | 'live' | 'concluded';

export function boardStateOf({ board, entriesError, roundsError, status }: { board: Pick<ChQBoard, 'rows'> | null; entriesError: boolean; roundsError: boolean; status: ChQStatus }): ChBoardState {
  if (entriesError) return 'field';
  if (roundsError || !board) return 'scores';
  if (!board.rows.some((r) => r.played > 0)) return 'empty';
  if (status === 'completed') return 'concluded';
  return board.rows.filter((r) => r.played > 0).length === 1 ? 'first' : 'live';
}

/** STATES.md, first round: the one player on the board, whose card opens on that visit. Null in any other state. */
export function firstRoundPlayer(board: Pick<ChQBoard, 'rows'> | null, status: ChQStatus): string | null {
  if (!board || status === 'completed') return null;
  const scored = board.rows.filter((r) => r.played > 0);
  return scored.length === 1 ? scored[0]!.playerId : null;
}

/** STATES.md, offline: the banner's two parts, the bold lead and the rest, with the time the board on screen was read. */
export function offlineBanner(at: string | null): ChSegment[] {
  return [{ text: 'You’re offline.', bold: true }, { text: at ? ` This is the board from ${at}. It updates when you’re back.` : ' This is the last board that loaded. It updates when you’re back.' }];
}

/** STATES.md, offline: the section head's right side. */
export const offlineLabel = (at: string | null): string => (at ? `Offline · from ${at}` : 'Offline');
