import { firstName } from '../../lib/names';
import { formatAvg } from '../../lib/format';
import { plural, pluralWord } from '../../lib/plural';
import { roundsOwed, slottedRounds } from '@/lib/coachhelm/v3/qualifying/ranking';
import { cutLine, namesOf, oneDecimal, perRound, raceOf, wonBy, type ChRace, type ChSegment } from './board-v2/derive';
import { findViewer, isFullRound, lineGapText, sameRounds, viewerVsLines, type ChQBoard, type ChQRound, type ChQRow, type ChQSelectionState, type ChQStatus } from './model';

/**
 * What the list says about a qualifier beyond its top few rows, and how each round of it played. All of it is read off the board the
 * loader already builds (`buildBoard`), as pure functions: no read, clock or storage here.
 *
 * What a player may be told: the board's own places, totals and movement, which their leaderboard shows; never whose card a
 * teammate's single round is, since a player sees only their own rounds (RoundsShowcase, FieldStrip).
 */

export interface ChQLowRound {
  /** Left out for a player when the round isn't theirs: with no name and no way in. */
  name?: string;
  roundId?: string;
  isYou?: boolean;
  strokes: number;
  toPar: number;
  round: number;
}

export interface ChQResult {
  /** Everyone level in first place. */
  winners: string;
  tied: boolean;
  toPar: number;
  /** Strokes over second, when the two played the same rounds and aren't level. */
  margin: number | null;
}

export interface ChQBrief {
  /** The scored field on one line of average to par a round, with the score line. Null with fewer than two scored. */
  race: ChRace | null;
  /** Who holds the last spot on score and by how much, in the coach's iPhone board's words. */
  line: ChSegment[] | null;
  /** The same margin as a figure: the last place on score, the player after it, and the gap (a round while play is on, in shots once closed). Null when level or not comparable. */
  edge: { holder: string; chaser: string; gap: string; unit: string } | null;
  /** Who has a place on score as it stands, in order; players level at the last one are left out until the coach decides. */
  holding: Array<{ playerId: string; name: string }>;
  /** Level at the last place on score: who, and for how many places. */
  level: { names: string; spots: number } | null;
  /** Where the viewer is against the line, in the qualifier page's words. A player's only. */
  mine: string | null;
  /** Who still owes rounds, most first. Names are the coach's to chase, so a player's carries none. */
  owing: Array<{ playerId: string; name: string; rounds: number }>;
  low: ChQLowRound | null;
  climb: { playerId: string; name: string; places: number } | null;
  /** Once it is closed: who finished first. */
  result: ChQResult | null;
  /** The confirmed squad in the board's order; null until it is confirmed, or when it didn't load. */
  squad: Array<{ playerId: string; name: string }> | null;
  /** Players with a place on the board: what "4th of 9" counts. */
  ranked: number;
}

/** A full round as the board counts it: one a slot, in the slot it counts in. */
type CountedRound = ChQRound & { total: number; toPar: number };

/** The rounds of a row the board counts (`slottedRounds`, its own rule): a second card in the same slot is left out, and a round with no stored number takes the slot it fills. */
function countedFull(row: ChQRow, numRounds: number): CountedRound[] {
  return slottedRounds(
    row.rounds.map((r) => ({ number: r.numbered === false ? null : r.number, total: r.total, toPar: r.toPar })),
    numRounds,
  )
    .map((s) => ({ ...row.rounds[s.index]!, number: s.slot }) as CountedRound)
    .filter(isFullRound)
    .sort((a, b) => a.number - b.number);
}

/** The round's page, when it has one: a score the coach entered for a round nobody posted has no card behind it. */
const cardId = (r: Pick<ChQRound, 'id' | 'corrected'>): string | undefined => (r.corrected && r.corrected.from === null ? undefined : r.id);

/** The lowest full round on the board; the earlier round, then the board's order, settles a tie. */
function lowOf(board: Pick<ChQBoard, 'rows'>, numRounds: number): { row: ChQRow; id: string | undefined; strokes: number; toPar: number; round: number } | null {
  let best: ReturnType<typeof lowOf> = null;
  for (const row of board.rows) {
    for (const r of countedFull(row, numRounds)) {
      if (!best || r.toPar < best.toPar || (r.toPar === best.toPar && (r.total < best.strokes || (r.total === best.strokes && r.number < best.round)))) {
        best = { row, id: cardId(r), strokes: r.total, toPar: r.toPar, round: r.number };
      }
    }
  }
  return best;
}

function edgeOf(board: Pick<ChQBoard, 'rows' | 'topScore'>, status: ChQStatus, selectionState: ChQSelectionState): ChQBrief['edge'] {
  const last = board.topScore > 0 ? board.rows[board.topScore - 1] : undefined;
  const next = board.rows[board.topScore];
  if (!last || !next || selectionState === 'selected' || last.state === 'tie' || next.state === 'tie') return null;
  if (status === 'completed') {
    if (!sameRounds(last, next)) return null;
    const shots = next.toPar! - last.toPar!;
    return shots > 0 ? { holder: last.name, chaser: next.name, gap: String(shots), unit: pluralWord(shots, 'shot') } : null;
  }
  const a = perRound(last);
  const b = perRound(next);
  const gap = a == null || b == null ? 0 : Math.round((b - a) * 10) / 10;
  return gap > 0 ? { holder: last.name, chaser: next.name, gap: oneDecimal(gap), unit: gap === 1 ? 'shot a round' : 'shots a round' } : null;
}

/** Who has a place on score as it stands, in order. Players level at the last one are left out until the coach decides. */
export const holdingOf = (board: Pick<ChQBoard, 'rows' | 'topScore'>): Array<{ playerId: string; name: string }> =>
  board.rows
    .slice(0, board.topScore)
    .filter((r) => r.state !== 'tie')
    .map((r) => ({ playerId: r.playerId, name: r.name }));

export function briefOf(
  board: ChQBoard,
  q: { status: ChQStatus; selectionState: ChQSelectionState; numRounds: number; coach: boolean; viewerId?: string | null; /** Null when the read failed or it isn't confirmed. */ squadIds?: readonly string[] | null },
): ChQBrief {
  const field = [...board.rows, ...board.unscored];
  const me = q.coach ? null : findViewer(board, q.viewerId);
  const race = raceOf(board, new Set());
  const low = lowOf(board, q.numRounds);
  const lowIsMine = !!low && !!me && low.row.playerId === me.playerId;
  const climber = board.rows.reduce<ChQRow | null>((best, r) => (r.move != null && r.move > 0 && (!best || r.move > best.move!) ? r : best), null);
  const first = board.rows.filter((r) => r.position === 1);
  const vs = me && q.selectionState !== 'selected' ? viewerVsLines(board, me.playerId, 'open', q.numRounds) : null;
  const gap = vs?.gaps[0];
  // A confirmed squad is the answer: nobody is "holding" a place after it, whatever the standings say.
  const decided = q.selectionState === 'selected';
  const holding = decided ? [] : holdingOf(board);
  const level = decided ? [] : board.rows.filter((r) => r.state === 'tie');
  const ids = q.squadIds ? new Set(q.squadIds) : null;
  return {
    race: race.dots.length >= 2 ? race : null,
    line: cutLine(board, q.status, q.selectionState),
    edge: edgeOf(board, q.status, q.selectionState),
    holding,
    level: level.length > 1 ? { names: namesOf(level), spots: Math.max(1, board.topScore - holding.length) } : null,
    mine: vs && gap ? lineGapText(gap, vs.me, q.numRounds, firstName) : null,
    owing:
      q.coach && q.status === 'in_progress'
        ? field
            .map((r) => ({ playerId: r.playerId, name: r.name, rounds: roundsOwed(r.played, q.numRounds, board.countBest ?? null) }))
            .filter((r) => r.rounds > 0)
            .sort((a, b) => b.rounds - a.rounds)
        : [],
    low: low ? { strokes: low.strokes, toPar: low.toPar, round: low.round, ...(q.coach || lowIsMine ? { name: low.row.name, ...(low.id ? { roundId: low.id } : {}) } : {}), ...(lowIsMine ? { isYou: true } : {}) } : null,
    climb: climber ? { playerId: climber.playerId, name: climber.name, places: climber.move! } : null,
    result:
      q.status === 'completed' && first.length && first[0]!.toPar != null
        ? { winners: first.length > 1 ? namesOf(first) : first[0]!.name, tied: first.length > 1, toPar: first[0]!.toPar, margin: first.length > 1 ? null : (wonBy(board)?.shots ?? null) }
        : null,
    // Someone who has left the team since is still on the squad they made.
    squad: ids ? [...field, ...(board.out ?? [])].filter((r) => ids.has(r.playerId)).map((r) => ({ playerId: r.playerId, name: r.name })) : null,
    ranked: board.rows.length,
  };
}

/** "Alex 2, Pat 1 and 3 more": who owes rounds, as far as one line holds. */
export function owingText(owing: ChQBrief['owing'], most = 3): string {
  const shown = owing.slice(0, most).map((o) => `${firstName(o.name)} ${o.rounds}`);
  const more = owing.length - shown.length;
  return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
}

/** "Won by 3 shots", "Level in first place", or nothing when the margin can't be said (different rounds played). */
export const resultText = (r: ChQResult): string | null => (r.tied ? 'Level in first place' : r.margin ? `Won by ${plural(r.margin, 'shot')}` : null);

// ── How each round played ────────────────────────────────────────────────────────────────────────────────────────────

export interface ChQRoundSpread {
  number: number;
  /** Full rounds in. */
  cards: number;
  /** Where it was played, when every card that says so says the same. */
  course: string | null;
  low: number;
  high: number;
  /** The field's average to par, one decimal kept. */
  avg: number;
  /** Who shot the low, and their round: a coach's only. */
  lowName?: string;
  lowId?: string;
  /** The one player marked on every row: the viewer, or a coach's leader. */
  mark: { toPar: number; id?: string } | null;
}

/**
 * Each round's spread to par over its 18-hole cards: low, average, high, and one player followed across the rounds (the viewer; for a
 * coach, the leader). Nine-hole cards are left out, since their to par isn't comparable. A round with fewer than two cards has no spread.
 */
export function roundSpreads(board: Pick<ChQBoard, 'rows'>, numRounds: number, view: { coach: boolean; playerId: string | null | undefined }): ChQRoundSpread[] {
  const counted = board.rows.map((row) => ({ row, rounds: countedFull(row, numRounds) }));
  return Array.from({ length: Math.max(0, numRounds) }, (_, i) => i + 1).flatMap((number) => {
    const cards = counted.flatMap(({ row, rounds }) => rounds.filter((r) => r.number === number).map((r) => ({ row, r, toPar: r.toPar })));
    if (cards.length < 2) return [];
    const low = cards.reduce((a, b) => (b.toPar < a.toPar ? b : a));
    const courses = new Set(cards.map((c) => c.r.course).filter((c): c is string => !!c));
    const mine = view.playerId ? cards.find((c) => c.row.playerId === view.playerId) : undefined;
    return [
      {
        number,
        cards: cards.length,
        course: courses.size === 1 ? [...courses][0]! : null,
        low: low.toPar,
        high: Math.max(...cards.map((c) => c.toPar)),
        avg: cards.reduce((t, c) => t + c.toPar, 0) / cards.length,
        ...(view.coach ? { lowName: low.row.name, ...(cardId(low.r) ? { lowId: cardId(low.r) } : {}) } : {}),
        mark: mine ? { toPar: mine.toPar, ...(cardId(mine.r) ? { id: cardId(mine.r) } : {}) } : null,
      },
    ];
  });
}

/** The round the field found hardest and easiest, in words: "Round 2 played hardest, 1.5 a player over round 1." Null with fewer than two rounds or no difference. */
export function hardestText(spreads: readonly ChQRoundSpread[]): string | null {
  if (spreads.length < 2) return null;
  const by = [...spreads].sort((a, b) => b.avg - a.avg);
  const hard = by[0]!;
  const easy = by[by.length - 1]!;
  const gap = oneDecimal(hard.avg - easy.avg);
  return gap === '0' ? null : `Round ${hard.number} played hardest, ${gap} a player over round ${easy.number}.`;
}

/** The marked player against the field's average in the same rounds, a round: below zero is better than the field. Null with no card of theirs to compare. */
export function againstField(spreads: readonly ChQRoundSpread[]): { gap: number; rounds: number } | null {
  const played = spreads.filter((s) => s.mark);
  if (!played.length) return null;
  const gap = played.reduce((t, s) => t + s.mark!.toPar - s.avg, 0) / played.length;
  return { gap: Math.round(gap * 10) / 10, rounds: played.length };
}

// ── Across qualifiers ────────────────────────────────────────────────────────────────────────────────────────────────

/** Squads made across the confirmed qualifiers, most first, then by name. */
export function squadPlaces(items: ReadonlyArray<{ brief?: ChQBrief | null }>): { of: number; players: Array<{ playerId: string; name: string; made: number }> } {
  const by = new Map<string, { playerId: string; name: string; made: number }>();
  let of = 0;
  for (const i of items) {
    const squad = i.brief?.squad;
    if (!squad?.length) continue;
    of += 1;
    for (const p of squad) {
      const was = by.get(p.playerId);
      by.set(p.playerId, { ...p, made: (was?.made ?? 0) + 1 });
    }
  }
  return { of, players: [...by.values()].sort((a, b) => b.made - a.made || a.name.localeCompare(b.name)) };
}

/** A player's line in a finished qualifier: "4 of 9" as place and field. */
export const placeNumber = (position: string | null): number | null => {
  const n = Number((position ?? '').replace(/^T/, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// ── Selections ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Recent form in the fewest words a row holds: "Last 3: 74, 71, 78 · season average 74.6". `here`: the rounds the row already shows, in
 * order. When the last few are just those, only the average is new.
 */
export function formShort(form: { last: number[]; avg: number | null } | undefined, here: readonly number[] = []): string | null {
  if (!form || !form.last.length) return null;
  const recent = [...here].reverse();
  const same = recent.length >= form.last.length && form.last.every((t, i) => t === recent[i]);
  return [same ? null : `${form.last.length > 1 ? `Last ${form.last.length}` : 'Last round'}: ${form.last.join(', ')}`, form.avg != null ? `season average ${formatAvg(form.avg)}` : null].filter(Boolean).join(' · ') || null;
}
