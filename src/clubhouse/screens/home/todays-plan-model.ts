import type { ChPlayerPracticeHome, ChPracticeHome, ChPracticeLoad, ChPracticeTile, ChPracticeUpNext } from '../../data/practice-home-shape';
import { formatClock, zoneWallParts } from '../../lib/dates';

/**
 * RD-002: what Today's plan draws, worked out from the practice loaders' answer. Pure, so every state can be tested and
 * shot without a database. The card reads loaders Practice already uses (call C-3): no new query.
 *
 * Coach: today's tile on the week; Up next's rows when Up next is that practice. Player: `next` when its plan is on today's tile.
 */
export type PlanBlockState = 'past' | 'next' | 'later';
export interface PlanBlock {
  key: string;
  min: number;
  /** Always the block's own name: the strip lists the ones it has no room to write. */
  name: string;
  /** 15 minutes or more: may carry its words on the strip, when they also fit its width (TodaysPlan's `measured`). */
  fits: boolean;
  state: PlanBlockState;
}
export interface PlanEnds {
  from: string;
  /** The middle block's start, and where it falls on the strip (0 to 1). */
  mid: { label: string; at: number } | null;
  to: string | null;
}
/** The package's failed-card line, kept in one place (not in a client file) so the card and the preview read the same words. */
export const PLAN_REASSURE = 'Your plans are safe.';

export type PlanChip = 'Draft' | 'Edits not published' | 'On now' | 'Done';

export type TodaysPlanView =
  /** The team has no practice feature: the card isn't drawn and the board closes the gap. */
  | { kind: 'hidden' }
  | { kind: 'failed' }
  /** No practice today. */
  | { kind: 'none' }
  /** A practice today, no plan written (a coach). */
  | { kind: 'noplan'; time: string; title: string; place: string; newHref: string }
  /** Today's practice is over and never had a plan (a coach). A practice did run, so this is never "No practice today". */
  | { kind: 'done'; time: string }
  /** A practice today the coach hasn't posted a plan for (a player). */
  | { kind: 'unposted'; time: string; title: string; place: string; /** The practice is over: no plan was ever posted for it. */ over: boolean }
  | {
      kind: 'plan';
      chip: PlanChip | null;
      time: string;
      title: string;
      place: string;
      minutes: number | null;
      /** The label above the strip: the rotation the day is in; left out when there are no blocks. */
      label: string | null;
      blocks: PlanBlock[];
      ends: PlanEnds | null;
      href: string | null;
    };

/** The shortest block that can carry its name on the strip. */
const NAME_FITS_MIN = 15;

/** The strip on a 390pt phone, a block's side padding, the gap between blocks, and a wide letter of the 13px label. */
const PHONE_STRIP = 330;
const SEG_PAD = 16;
const SEG_GAP = 4;
const LETTER = 8;

/**
 * Whether each block's longest word fits its share of a phone's strip: the answer before the drawn strip is measured (the server's
 * frame), so a word is never cut. A word breaks only at a space or after a hyphen.
 */
export function wordsFitPhone(blocks: readonly PlanBlock[]): boolean[] {
  const total = blocks.reduce((n, b) => n + b.min, 0);
  const room = PHONE_STRIP - SEG_GAP * (blocks.length - 1);
  return blocks.map((b) => {
    const longest = Math.max(0, ...b.name.replace(/-/g, '- ').split(/\s+/).map((w) => w.length));
    return b.fits && (b.min / total) * room - SEG_PAD >= longest * LETTER;
  });
}

/** A stop's line is its drill, then its note ("Lag ladder · 10 balls from 30 feet"); a block has room for the drill alone. */
const drillOf = (line: string) => line.split(' · ')[0]!;

export const NEW_PLAN_HREF = '/golf/dashboard/practice?new=1';

/** "3:30 PM" to minutes into the day; null for anything else ("All day"). */
export function clockMinutes(text: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})(?:\s*([AP])M)?$/i.exec((text ?? '').trim());
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === 'P' ? 12 : 0);
  return h * 60 + Number(m[2]);
}

/** The clock without its AM/PM: the strip's ends are "3:30", the PM sits beside the big time. */
export const bareClock = (text: string): string => text.replace(/\s*[AP]M$/i, '');

/** Minutes into the day on a team's wall clock, from an instant. */
export function minutesInZone(ms: number, zone: string): number {
  const wall = zoneWallParts(ms, zone);
  return wall ? wall.hour * 60 + wall.minute : 0;
}

const stateChip = (s: string | undefined): PlanChip | null => (s === 'Draft' ? 'Draft' : s === 'Edits not published' ? s : s === 'Done' ? 'Done' : null);

/** Which block is on: the one running now; before the day starts, the first; once it is over, none. Earlier blocks are past, later ones later. */
function blockStates(starts: Array<{ start: number; min: number }>, nowMin: number | null, over: boolean): PlanBlockState[] {
  if (over) return starts.map(() => 'past');
  if (nowMin == null || starts.length === 0) return starts.map((_, i) => (i === 0 ? 'next' : 'later'));
  const live = starts.findIndex((b) => nowMin >= b.start && nowMin < b.start + b.min);
  const on = live >= 0 ? live : starts.findIndex((b) => b.start > nowMin);
  if (on < 0) return starts.map(() => 'past');
  return starts.map((_, i) => (i < on ? 'past' : i === on ? 'next' : 'later'));
}

/** What the clock says of a plan with blocks: on now, or over. A draft or an edited plan keeps its own word until the day is done. */
function clockChip(chip: PlanChip | null, started: boolean, over: boolean): PlanChip | null {
  if (chip === 'Draft') return chip;
  if (over) return 'Done';
  return chip ?? (started ? 'On now' : null);
}

const matchesToday = (item: ChPracticeTile['items'][number], up: ChPracticeUpNext | null) => !!up && ((item.href != null && (item.href === up.planHref || item.href === up.editHref)) || (item.eventId != null && item.eventId === up.eventId));

export function coachTodaysPlan(load: ChPracticeLoad<ChPracticeHome>, nowMs: number): TodaysPlanView {
  if (load.status === 'unavailable') return { kind: 'hidden' };
  if (load.status === 'failed') return { kind: 'failed' };
  const d = load.data;
  const tile = d.week.find((t) => t.today);
  const items = tile?.items ?? [];
  const up = d.upNext;
  const item = items.find((i) => matchesToday(i, up)) ?? items.find((i) => i.state !== 'Done') ?? items[0];
  if (!item) return { kind: 'none' };
  if (item.state === 'No plan') {
    // A practice that ended with no plan has no event id: it ran, so the card says so and offers no plan to write.
    const event = d.open.find((e) => e.id === item.eventId);
    if (!event) return { kind: 'done', time: item.time };
    return { kind: 'noplan', time: item.time, title: event.title, place: event.place, newHref: `${NEW_PLAN_HREF}&event=${encodeURIComponent(event.id)}` };
  }
  const chip = stateChip(item.state);
  const rows = matchesToday(item, up) && up ? up.rows.filter((r) => (r.min ?? 0) > 0) : [];
  if (up && matchesToday(item, up) && rows.length > 0) {
    const fromClock = up.from ?? item.time;
    const start0 = clockMinutes(fromClock);
    let cursor = start0 ?? 0;
    const starts = rows.map((r) => {
      const b = { start: cursor, min: r.min! };
      cursor += r.min!;
      return b;
    });
    const nowMin = start0 == null ? null : minutesInZone(nowMs, d.zone);
    const states = blockStates(starts, nowMin, chip === 'Done');
    const sum = rows.reduce((n, r) => n + r.min!, 0);
    const midIdx = Math.floor(rows.length / 2);
    const holding = states.indexOf('next');
    const labelRow = rows[nowMin != null && holding >= 0 && starts[holding]!.start <= nowMin ? holding : 0]!;
    return {
      kind: 'plan',
      chip: clockChip(chip, start0 != null && nowMin! >= start0, start0 != null && nowMin! >= start0 + sum),
      time: fromClock,
      title: up.title,
      place: rows[0]!.place,
      minutes: sum,
      label: labelRow.title,
      blocks: rows.map((r, i) => ({ key: `${i}`, min: r.min!, name: r.title, fits: r.min! >= NAME_FITS_MIN, state: states[i]! })),
      ends: { from: bareClock(fromClock), mid: rows.length > 2 ? { label: rows[midIdx]!.time, at: (starts[midIdx]!.start - starts[0]!.start) / sum } : null, to: up.to ? bareClock(up.to) : null },
      href: up.planHref ?? up.editHref,
    };
  }
  // A plan whose blocks this read doesn't carry (a second practice later in the day, or one already over): its time and title, no strip.
  const row = [...d.published, ...d.drafts, ...d.past].find((r) => r.href === item.href);
  return { kind: 'plan', chip, time: item.time, title: row?.title ?? 'Practice', place: '', minutes: null, label: null, blocks: [], ends: null, href: item.href };
}

export function playerTodaysPlan(load: ChPracticeLoad<ChPlayerPracticeHome>, nowMs: number): TodaysPlanView {
  if (load.status === 'unavailable') return { kind: 'hidden' };
  if (load.status === 'failed') return { kind: 'failed' };
  const d = load.data;
  const items = d.week.find((t) => t.today)?.items ?? [];
  if (items.length === 0) return { kind: 'none' };
  const next = d.next;
  // `next` is today's when its plan is an item on today's tile. If it isn't, today is a practice with no plan, or one that has run.
  const item = next ? items.find((i) => i.href === next.planHref) : undefined;
  if (!next || !item) {
    // Of two practices today, the one still to come; else the last that ran.
    const first = items.find((i) => i.state !== 'Done') ?? items[items.length - 1]!;
    // A plan that was posted and has run: the loader moves it to `past` and `next` points at a later day. It is done, not unposted.
    const done = first.href ? d.past.find((r) => r.href === first.href) : undefined;
    if (done) return { kind: 'plan', chip: 'Done', time: first.time, title: done.title, place: '', minutes: null, label: null, blocks: [], ends: null, href: done.href };
    return { kind: 'unposted', time: first.time, title: first.title ?? 'Practice', place: first.place ?? '', over: first.state === 'Done' };
  }
  const stops = next.stops.filter((s) => s.startsAt != null && s.endsAt != null && s.endsAt > s.startsAt);
  const mins = stops.map((s) => Math.round((s.endsAt! - s.startsAt!) / 60_000));
  const sum = mins.reduce((a, b) => a + b, 0);
  // The running stop, else the next one to start, from the clock: the loader's now/next flags are a snapshot from when it read.
  let on = stops.findIndex((s) => s.startsAt! <= nowMs && nowMs < s.endsAt!);
  if (on < 0) on = stops.findIndex((s) => s.startsAt! > nowMs);
  const states: PlanBlockState[] = stops.map((_, i) => (on < 0 ? 'past' : i < on ? 'past' : i === on ? 'next' : 'later'));
  const midIdx = Math.floor(stops.length / 2);
  const zone = next.zone;
  const fmt = (ms: number) => (zone ? bareClock(formatClock(ms, zone)) : '');
  return {
    kind: 'plan',
    chip: stops.length ? clockChip(null, nowMs >= stops[0]!.startsAt!, nowMs >= stops[stops.length - 1]!.endsAt!) : null,
    time: item.time,
    title: next.title,
    place: next.stops[0]?.place ?? '',
    minutes: sum || null,
    label: next.group?.name ?? null,
    blocks: stops.map((s, i) => ({ key: `${i}`, min: mins[i]!, name: drillOf(s.line), fits: mins[i]! >= NAME_FITS_MIN, state: states[i]! })),
    ends: stops.length ? { from: bareClock(item.time), mid: stops.length > 2 && sum > 0 ? { label: stops[midIdx]!.time, at: (stops[midIdx]!.startsAt! - stops[0]!.startsAt!) / 60_000 / sum } : null, to: zone ? fmt(stops[stops.length - 1]!.endsAt!) : null } : null,
    href: next.planHref,
  };
}
