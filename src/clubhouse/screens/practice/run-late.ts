import { evenTurns, stationsLen, turnLens, type PlanBlock, type PlanBodyV2, type StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { MAX_MIN } from './builder/builder-model';

/**
 * Running late (PRAC-2, owner pick A, 3 Dec 2026): the pure half of Run's one sheet. During practice it moves the rest of
 * practice by growing or shrinking the block under way; before practice it moves the start (the calendar event's time), so
 * Warm-up keeps its length. The sheet shows each block's new time beside the old before anything is saved, and its key says
 * what really moves, which is not always the step chosen: a block never goes under 5 minutes, and a turn never ends before
 * the minutes already played in it. Turns a rotation has finished keep their times (PRAC-C19).
 */

/** The steps the sheet offers: earlier by 5, later by 5, 10 or 15. */
export const LATE_STEPS = [-5, 5, 10, 15] as const;
export type LateStep = (typeof LATE_STEPS)[number];

const MIN_BLOCK = 5;
/** The longest turn the builder sets, and the longest `turnMin` a plan can store. */
const MAX_TURN = 60;
/** A saved length goes in 5s, so a rotation moves by 5, 10 or 15 minutes, or not at all. */
const LEN_STEP = 5;

/**
 * A rotation `into` minutes in, moved by `by`. The turns already played stay as they were; the minutes go one at a time to the turn under
 * way and those after it, so three turns left share 10 minutes as 4, 3 and 3. Time to change stations belongs to the turn that comes next.
 * When the turns left can't give all of it, what they can give is taken in 5s.
 */
function lateRotation(b: StationsBlock, by: number, into: number): StationsBlock {
  const was = turnLens(b);
  let on = 0;
  let from = 0;
  while (on < b.turns - 1 && from + was[on]! <= into) from += was[on++]! + b.moveMin;
  const floor = (t: number) => Math.max(MIN_BLOCK, t === on ? Math.ceil(into - from) : 0);
  const share = (minutes: number): StationsBlock => {
    const lens = [...was];
    let left = Math.abs(minutes);
    for (let moved = true; left > 0 && moved; ) {
      moved = false;
      for (let t = on; t < lens.length && left > 0; t++) {
        if (minutes < 0 && lens[t]! <= floor(t)) continue;
        lens[t]! += Math.sign(minutes);
        left -= 1;
        moved = true;
      }
    }
    if (left > 0) return share(Math.sign(minutes) * Math.floor((Math.abs(minutes) - left) / LEN_STEP) * LEN_STEP);
    if (minutes === 0) return b;
    // Every turn still the same length the builder can set: it is simply that length.
    const same = lens.every((m) => m === lens[0]) && lens[0]! % LEN_STEP === 0 && lens[0]! <= MAX_TURN;
    const next: StationsBlock = same ? { ...evenTurns(b), turnMin: lens[0]! } : { ...b, turnMins: lens };
    return { ...next, len: stationsLen(next) };
  };
  return share(Math.min(by, Math.floor((MAX_MIN - b.len) / LEN_STEP) * LEN_STEP));
}

/**
 * The block under way, `into` minutes in, `by` minutes longer (or shorter). A Team, Course, Own work or Break block changes its own
 * length, inside the builder's bounds. A Stations block changes only its turns still to play.
 */
export function lateBlock(b: PlanBlock, by: number, into = 0): PlanBlock {
  if (b.kind === 'stations') return lateRotation(b, by, into);
  return { ...b, len: Math.min(MAX_MIN, Math.max(MIN_BLOCK, b.len + by)) };
}

/** Minutes since the block at `index` began. */
export function minutesInto(body: PlanBodyV2, start: Date, index: number, now: number): number {
  const before = body.variants.main.blocks.slice(0, index).reduce((n, b) => n + b.len, 0);
  return Math.max(0, (now - start.getTime()) / 60_000 - before);
}

/** The plan with the block at `index` moved by `by`, `into` minutes after it began (the shift Run saves and republishes). */
export function lateBody(body: PlanBodyV2, index: number, by: number, into = 0): PlanBodyV2 {
  const blocks = body.variants.main.blocks.map((b, i) => (i === index ? lateBlock(b, by, into) : b));
  return { ...body, variants: { ...body.variants, main: { blocks } } };
}

const total = (body: PlanBodyV2) => body.variants.main.blocks.reduce((n, b) => n + b.len, 0);

export interface LateRow {
  id: string;
  title: string;
  /** When it starts now, and when it started before the move (equal for the block under way, whose end moves). */
  at: Date;
  was: Date;
  /** The block under way: its end moves, so the row says its new end instead of a new start. */
  current?: { end: Date; wasEnd: Date };
}

export interface LatePreview {
  /** What really moves, in minutes: the new end less the old (0 when a clamp leaves nothing to move). */
  moved: number;
  end: Date;
  wasEnd: Date;
  rows: LateRow[];
  /** Minutes past the practice's calendar end (R10: a warning, never a block); null when it fits or the practice has no end. */
  over: number | null;
}

/** During practice: the block under way and every block after it, with their new times beside the old. */
export function latePreview(body: PlanBodyV2, start: Date, index: number, by: number, eventEnd: Date | null, into = 0): LatePreview {
  const next = lateBody(body, index, by, into);
  const s = start.getTime();
  const before = body.variants.main.blocks;
  const after = next.variants.main.blocks;
  let was = s;
  let at = s;
  const rows: LateRow[] = [];
  for (let i = 0; i < before.length; i++) {
    const b = before[i]!;
    const n = after[i]!;
    if (i === index) rows.push({ id: b.id, title: b.title, at: new Date(at), was: new Date(was), current: { end: new Date(at + n.len * 60_000), wasEnd: new Date(was + b.len * 60_000) } });
    else if (i > index) rows.push({ id: b.id, title: b.title, at: new Date(at), was: new Date(was) });
    was += b.len * 60_000;
    at += n.len * 60_000;
  }
  const end = new Date(s + total(next) * 60_000);
  const moved = Math.round((end.getTime() - (s + total(body) * 60_000)) / 60_000);
  return { moved, end, wasEnd: new Date(s + total(body) * 60_000), rows, over: overBy(end, eventEnd) };
}

/** Before practice: every block moves with the start, by exactly `by`, and the calendar's end moves with it. */
export function startPreview(body: PlanBodyV2, start: Date, by: number): LatePreview {
  const shift = by * 60_000;
  let at = start.getTime();
  const rows = body.variants.main.blocks.map((b) => {
    const row = { id: b.id, title: b.title, at: new Date(at + shift), was: new Date(at) };
    at += b.len * 60_000;
    return row;
  });
  return { moved: by, end: new Date(at + shift), wasEnd: new Date(at), rows, over: null };
}

/** How far past the practice's end the plan now runs, in whole minutes; null when it fits. */
export function overBy(end: Date, eventEnd: Date | null): number | null {
  if (!eventEnd) return null;
  const past = Math.ceil((end.getTime() - eventEnd.getTime()) / 60_000);
  return past > 0 ? past : null;
}

/** The steps a start move may take: none that puts the start at or before now. */
export function startSteps(start: Date, now: number): LateStep[] {
  return LATE_STEPS.filter((by) => start.getTime() + by * 60_000 > now);
}

/** The key's words: what it does, in the minutes that really move. */
export function lateKey(mode: 'rest' | 'start', moved: number, newStart?: string): string {
  if (mode === 'start') return newStart ? `Start at ${newStart}` : 'Move the start';
  if (moved === 0) return 'Nothing to move';
  return moved > 0 ? `Move the rest ${moved} min later` : `Move the rest ${-moved} min earlier`;
}

/** The step's label on the segment: a true minus for earlier. */
export const stepLabel = (by: number): string => (by < 0 ? `−${-by}` : `+${by}`);
