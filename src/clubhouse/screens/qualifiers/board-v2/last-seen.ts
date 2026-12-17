'use client';

/**
 * "New since you last looked" (docs/clubhouse/qualifier-leaderboard: STATES.md new round banner, SPEC §7 the New tag,
 * MOTION.md new round since last seen; flag clubhouse_qualifier_board_v2). Open decision 1 asks where last seen lives;
 * the table it proposes (`golf_qualifier_view_marks`) is held, so this keeps the mark the fallback way DATA-CONTRACT.md
 * names: per signed-in coach and qualifier, in localStorage, on this device. A coach on two devices sees a banner on each.
 *
 * The mark is what the coach saw: each round's id and strokes, and the order of the scored field. A round is new when its
 * id is not in the mark, or its strokes differ (a coach's correction since). With no mark, nothing is new: the first visit
 * only writes one. The mark is written after 3 s on the board, and when the coach leaves (unmount or pagehide), so a
 * banner never shows twice for the same rounds.
 *
 * Storage can be absent or refuse writes (private mode, quota): every access is guarded, and the board draws as it would
 * with no mark.
 *
 * The server cannot read localStorage, so on a reload it draws the board in today's order and the replay would then snap
 * the cards back to the old order at hydration (measured: the board painted final, then jumped 154 px for the banner and
 * the climbers back to their old slots). Writing the mark also leaves a small cookie, `ch_qv2_<qualifier>`, holding who
 * and a signature of the rounds seen. The route hands it to the board, and `replayPending` says whether this visit has
 * something to replay, so the board holds back (data-qv2-pending) until hydration and then paints from the old order.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChQBoard, ChQRow } from '../model';
import { roundsSig, seenCookie, seenHintValue } from './seen-hint';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** DATA-CONTRACT.md: written "when the coach leaves the board or after 3 s on it". */
export const SEEN_AFTER_MS = 3000;

export interface ChSeenMark {
  /** When it was written (ms since the epoch). */
  at: number;
  /** Every round on the board, by id: its strokes (null when the card has none). */
  rounds: Record<string, number | null>;
  /** The scored field's order, by player id. */
  order: string[];
}

export const seenKey = (userId: string, qualifierId: string) => `ch.qv2.seen.${userId}.${qualifierId}`;

function isMark(v: unknown): v is ChSeenMark {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  if (typeof m.at !== 'number' || !Array.isArray(m.order) || !m.order.every((id) => typeof id === 'string')) return false;
  if (!m.rounds || typeof m.rounds !== 'object' || Array.isArray(m.rounds)) return false;
  return Object.values(m.rounds as Record<string, unknown>).every((t) => t === null || typeof t === 'number');
}

export function readSeen(userId: string, qualifierId: string): ChSeenMark | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(seenKey(userId, qualifierId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isMark(parsed) ? parsed : null;
  } catch {
    // Blocked or malformed storage: no mark this visit.
    return null;
  }
}

export function writeSeen(userId: string, qualifierId: string, mark: ChSeenMark): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(seenKey(userId, qualifierId), JSON.stringify(mark));
  } catch {
    // A refused write: the next visit has no mark, so it shows nothing new.
  }
  try {
    if (typeof document !== 'undefined') document.cookie = `${seenCookie(qualifierId)}=${seenHintValue(userId, mark.rounds)}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // No cookie: the board paints as it would on a first look, and the replay runs after hydration.
  }
}

/**
 * True when the server-drawn board should wait for hydration: this device left a hint for this coach and the rounds on
 * the board are not the rounds it saw. Both the server and the first browser render ask it with the same inputs, so they
 * agree. A hint for nothing new, another coach's hint or no hint holds nothing back.
 */
export function replayPending(hint: string | null | undefined, userId: string | null, board: ChQBoard | null): boolean {
  if (!hint || !userId || !board) return false;
  const dot = hint.indexOf('.');
  if (dot < 0 || hint.slice(0, dot) !== userId.slice(0, 8)) return false;
  return hint.slice(dot + 1) !== roundsSig(markOf(board, 0).rounds);
}

const everyRow = (board: ChQBoard): ChQRow[] => [...board.rows, ...board.unscored, ...(board.out ?? [])];

/** What the coach sees on this board now, as a mark. */
export function markOf(board: ChQBoard, at: number): ChSeenMark {
  const rounds: Record<string, number | null> = {};
  for (const r of everyRow(board)) for (const round of r.rounds) rounds[round.id] = round.total;
  return { at, rounds, order: board.rows.filter((r) => r.played > 0).map((r) => r.playerId) };
}

export interface ChFreshRound {
  playerId: string;
  name: string;
  /** qualifier_round_number: the dot it fills. */
  number: number;
  total: number | null;
}

/** The rounds on `board` the mark has not seen (new, or corrected since), in the board's order, then by round. */
export function freshSince(board: ChQBoard, mark: ChSeenMark): ChFreshRound[] {
  const out: ChFreshRound[] = [];
  for (const r of everyRow(board)) {
    for (const round of [...r.rounds].sort((a, b) => a.number - b.number)) {
      const seen = Object.prototype.hasOwnProperty.call(mark.rounds, round.id);
      if (!seen || mark.rounds[round.id] !== round.total) out.push({ playerId: r.playerId, name: r.name, number: round.number, total: round.total });
    }
  }
  return out;
}

export interface ChSeg {
  text: string;
  bold?: boolean;
}

const named = (f: ChFreshRound, comma: boolean) => (f.total == null ? f.name : `${f.name}${comma ? ',' : ''} ${f.total}`);

/**
 * STATES.md, new round banner: "**1 new round since you last looked.** Eli Brandt, 68"; "**3 new rounds since you last
 * looked.** Eli Brandt 68, Ava Lindqvist 72 and 1 more"; the first ever, "**First round in.** Theo Marchetti, 73".
 * `firstEver`: the mark saw no rounds at all.
 */
export function seenBanner(fresh: readonly ChFreshRound[], firstEver: boolean): ChSeg[] {
  if (!fresh.length) return [];
  if (fresh.length === 1) {
    return [{ text: firstEver ? 'First round in.' : '1 new round since you last looked.', bold: true }, { text: ` ${named(fresh[0]!, true)}` }];
  }
  const shown = fresh.slice(0, 2).map((f) => named(f, false));
  const rest = fresh.length - shown.length;
  const names = rest > 0 ? `${shown.join(', ')} and ${rest} more` : shown.join(' and ');
  return [{ text: `${fresh.length} new rounds since you last looked.`, bold: true }, { text: ` ${names}` }];
}

export interface ChLastSeen {
  /** The banner's words; empty when nothing is new or it was dismissed. */
  banner: ChSeg[];
  /** Each player with a new round: the strokes of their latest new one ("Posted 68"). Kept for the visit. */
  fresh: ReadonlyMap<string, number | null>;
  /** The new rounds as [player, round number], for their dots. */
  rounds: ReadonlyArray<readonly [string, number]>;
  /** The order the coach last saw, for the replay; null with nothing new. */
  before: readonly string[] | null;
  /** The banner was scrolled past. */
  dismiss: () => void;
}

const NOTHING: Omit<ChLastSeen, 'dismiss'> = { banner: [], fresh: new Map(), rounds: [], before: null };

/**
 * Reads this coach's mark for this qualifier once, as the board first lands, and writes the board they are looking at
 * after SEEN_AFTER_MS and when they leave. Off (no flag, no signed-in user, no board): nothing is read or written.
 * The read is a layout effect, so a board the client draws shows its banner and replay in the same frame.
 */
export function useLastSeen({ on, userId, qualifierId, board }: { on: boolean; userId: string | null; qualifierId: string; board: ChQBoard | null }): ChLastSeen {
  const [found, setFound] = useState<Omit<ChLastSeen, 'dismiss'>>(NOTHING);
  const [dismissed, setDismissed] = useState(false);
  const latest = useRef(board);
  latest.current = board;
  const ready = on && !!userId && !!board;
  const read = useRef(false);
  useIsoLayoutEffect(() => {
    if (!ready || read.current) return;
    read.current = true;
    const mark = readSeen(userId!, qualifierId);
    const fresh = mark ? freshSince(board!, mark) : [];
    if (!mark || !fresh.length) return;
    const latestBy = new Map<string, number | null>();
    for (const f of fresh) latestBy.set(f.playerId, f.total);
    setFound({
      banner: seenBanner(fresh, Object.keys(mark.rounds).length === 0),
      fresh: latestBy,
      rounds: fresh.map((f) => [f.playerId, f.number] as const),
      before: mark.order,
    });
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const save = () => {
      if (latest.current) writeSeen(userId!, qualifierId, markOf(latest.current, Date.now()));
    };
    const t = window.setTimeout(save, SEEN_AFTER_MS);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [ready, userId, qualifierId]);
  return { ...found, banner: dismissed ? [] : found.banner, dismiss: () => setDismissed(true) };
}
