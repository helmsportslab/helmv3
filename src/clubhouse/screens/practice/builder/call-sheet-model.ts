import { formatWith } from '../../../lib/dates';
import { plural } from '../../../lib/plural';
import { evenTurn, validatePlan, type BlockKind, type DrillRef, type PlanBlock, type PlanBodyV2, type PlanLayout, type PlanProblem } from '@/lib/coachhelm/v3/practice-plan/model';
import type { DaySeg } from '../DayStrip';
import type { SaveStatus } from './useAutosave';
import type { DayKind, LayoutKey } from './builder-model';

export type { LayoutKey } from './builder-model';

/**
 * The call sheet's pure parts (RD-001): which layout is on screen, the rain plan's copy of the dry plan, the clock at each row, the session
 * bar's numbers, problems by row, the one notice that holds the slot, and the length chips. No React and no server, so each is tested on its own.
 */

/* ---------------------------------------------------------------- layouts */

/** The layout on screen: the dry plan, or the rain plan (the dry plan while the rain plan is off). */
export const layoutOf = (body: PlanBodyV2, key: LayoutKey): PlanLayout => (key === 'rain' ? (body.variants.rain ?? body.variants.main) : body.variants.main);

/** The plan with one layout replaced; the other stays as it was. */
export const withLayout = (body: PlanBodyV2, key: LayoutKey, layout: PlanLayout): PlanBodyV2 => ({ ...body, variants: { ...body.variants, [key]: layout } });

const freshId = (): string => globalThis.crypto.randomUUID();

/**
 * The rain plan starts as a copy of the dry plan: every block and every station gets an id of its own, so editing one never changes the
 * other. Grids stay (they name groups, which the two plans share), and so does everything else a coach wrote.
 */
export function copyDryToRain(main: PlanLayout): PlanLayout {
  const copy = structuredClone(main);
  return {
    blocks: copy.blocks.map((b): PlanBlock => {
      if (b.kind !== 'stations') return { ...b, id: freshId() };
      return { ...b, id: freshId(), stations: b.stations.map((s) => ({ ...s, id: freshId() })) };
    }),
  };
}

/* ---------------------------------------------------------------- publish */

/**
 * A publish waits this long with an Undo before anything is written or sent (RD-001 "What every option shares": "A 5 second ring with Undo,
 * then Published"). Its own number, not the toasts' ten second Undo window: the Sending notice's ring and its timer read this one.
 */
export const PUBLISH_HOLD_MS = 5_000;

/* ------------------------------------------------------------------ times */

const clock12 = (at: number, zone: string): string => formatWith(new Date(at), { hour: 'numeric', minute: '2-digit', timeZone: zone }).replace(/\u202f/g, ' ');
const dropMeridiem = (s: string): string => s.replace(/\s?[AP]M$/, '');

/** "5:00 PM": the clock with its AM or PM, for the bar's "Ends 5:00 PM". */
export const clockWithMeridiem = (at: Date | number, zone: string): string => clock12(+at, zone);

/** The clock at the start and end of each row, from the practice's start and each block's length. No AM or PM: the bar carries it. */
export function rowTimes(layout: PlanLayout, eventStart: Date, zone: string): Array<{ id: string; start: string; end: string }> {
  let at = +eventStart;
  return layout.blocks.map((b) => {
    const start = dropMeridiem(clock12(at, zone));
    at += b.len * 60_000;
    return { id: b.id, start, end: dropMeridiem(clock12(at, zone)) };
  });
}

/** Minutes the way the bar says them: "30 min", "3 h", "1 h 30 min" (a no-break space joins each number to its unit). */
export function minutesWords(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}\u00a0min`;
  return m ? `${h}\u00a0h ${m}\u00a0min` : `${h}\u00a0h`;
}

/**
 * The line under a row's name, as the pictures write it (A_p_loaded): a Team block's drill and place ("Make 7 from 5 feet, Putting green"),
 * a rotation's stations and turns ("3 stations, 20 min turns"), a Course block's note for the players ("Putt everything out", or its holes
 * when it has none), and a break's or own work's place.
 */
export function rowSub(b: PlanBlock, drillName: (d: DrillRef | null | undefined) => string | null = () => null): string {
  if (b.kind === 'team') return [drillName(b.drill), b.place.trim()].filter(Boolean).join(', ');
  if (b.kind === 'stations') return `${plural(b.stations.length, 'station')}, ${evenTurn(b) === null ? plural(b.turns, 'turn') : `${minutesWords(evenTurn(b)!)} turns`}`;
  if (b.kind === 'course') return b.note.trim() || `Holes ${b.holeFrom} to ${b.holeTo}`;
  if (b.kind === 'own') return b.place.trim() || 'Each player’s own list';
  return b.place.trim();
}

/* -------------------------------------------------------------- the bar */

export interface BarState {
  segs: DaySeg[];
  /** Minutes the plan runs past the practice's end; 0 when it fits. */
  overMin: number;
  /** Minutes in the layout's blocks (suggestions are not in it). */
  plannedMin: number;
  /** Minutes of the window with nothing planned (suggestions do not fill it). */
  openMin: number;
  /** The practice's length in minutes; null when the calendar gives no end. */
  windowMin: number | null;
  /** "On time", "15 min left" or "20 min over" (an empty plan: "3 h open"); with no end, what is planned. */
  status: string;
  tone: 'ok' | 'over';
  endsLabel: string | null;
}

/** A block's stretch on the bar: its drill's kind for Team and Own work, Skill for stations, Random for the course, plain for a break (D-3: derived, never stored). */
export function blockTone(b: PlanBlock, kindOf: (d: DrillRef | null | undefined) => DayKind): DayKind {
  if (b.kind === 'team') return kindOf(b.drill);
  if (b.kind === 'stations') return 'skill';
  if (b.kind === 'course') return 'random';
  return 'plain';
}

/**
 * What the session bar draws and says: one stretch per block as wide as its minutes, what is left of the window as open time, and the plan's status
 * against the practice's end. Suggestions are outlined stretches that take open time on the bar but are not counted in the status.
 */
export function barState(layout: PlanLayout, eventStart: Date, eventEnd: Date | null, zone: string, kindOf: (d: DrillRef | null | undefined) => DayKind = () => 'plain', ghosts: readonly PlanBlock[] = []): BarState {
  const plannedMin = layout.blocks.reduce((n, b) => n + b.len, 0);
  const ghostMin = ghosts.reduce((n, b) => n + b.len, 0);
  const windowMin = eventEnd ? Math.max(0, Math.round((+eventEnd - +eventStart) / 60_000)) : null;
  const openMin = windowMin == null ? 0 : Math.max(0, windowMin - plannedMin);
  const overMin = windowMin == null ? 0 : Math.max(0, plannedMin - windowMin);
  const segs: DaySeg[] = [
    ...layout.blocks.map((b): DaySeg => ({ id: b.id, min: b.len, tone: blockTone(b, kindOf) })),
    ...ghosts.map((b): DaySeg => ({ id: b.id, min: b.len, tone: 'ghost' })),
    ...(windowMin != null && windowMin - plannedMin - ghostMin > 0 ? [{ id: 'open', min: windowMin - plannedMin - ghostMin, tone: 'open' as const }] : []),
  ];
  // RD-001 Fit wording: "On time", "15 min left", "20 min over". A plan with nothing in it yet has the whole window open (A_p_empty: "3 h open").
  const status = windowMin == null ? `${minutesWords(plannedMin)} planned` : overMin > 0 ? `${minutesWords(overMin)} over` : openMin === 0 ? 'On time' : plannedMin === 0 ? `${minutesWords(openMin)} open` : `${minutesWords(openMin)} left`;
  return { segs, overMin, plannedMin, openMin, windowMin, status, tone: overMin > 0 ? 'over' : 'ok', endsLabel: eventEnd ? `Ends ${clockWithMeridiem(eventEnd, zone)}` : null };
}

/* ------------------------------------------------------------ validation */

type Checked = { errors: PlanProblem[]; warnings: PlanProblem[] };
type CheckCtx = Parameters<typeof validatePlan>[1];

/** validatePlan checks the dry layout only, so the rain plan is checked by handing it in as the main one. */
export function validateBoth(body: PlanBodyV2, ctx: CheckCtx = {}): { main: Checked; rain: Checked | null } {
  const rain = body.variants.rain;
  return { main: validatePlan(body, ctx), rain: rain ? validatePlan({ ...body, variants: { main: rain, rain: null } }, ctx) : null };
}

/** The key problems with no row go under: the plan's own limits and "a player isn't in a group". */
export const SESSION_KEY = 'session';
export type RowProblem = PlanProblem & { level: 'error' | 'warning' };

/** One layout's problems by the block they belong to, errors first; a problem with no block goes under `session`. */
export function problemsByBlock(result: Checked): Map<string, RowProblem[]> {
  const by = new Map<string, RowProblem[]>();
  const put = (p: PlanProblem, level: RowProblem['level']) => {
    const key = p.blockId ?? SESSION_KEY;
    by.set(key, [...(by.get(key) ?? []), { ...p, level }]);
  };
  for (const p of result.errors) put(p, 'error');
  for (const p of result.warnings) put(p, 'warning');
  return by;
}

export interface FixSummary {
  /** Errors in both plans: the N in "Fix N things before publishing". */
  count: number;
  /** How many of them are in the rain plan. */
  rain: number;
  first: { problem: PlanProblem; layout: LayoutKey } | null;
}
/** The errors that stop a publish, counted over both plans. The first is the plan on screen's, or the other plan's when this one has none. */
export function fixSummary(both: { main: Checked; rain: Checked | null }, viewing: LayoutKey): FixSummary {
  const main = both.main.errors;
  const rain = both.rain?.errors ?? [];
  const order: Array<[LayoutKey, PlanProblem[]]> = viewing === 'rain' ? [['rain', rain], ['main', main]] : [['main', main], ['rain', rain]];
  const hit = order.find(([, list]) => list.length > 0);
  return { count: main.length + rain.length, rain: rain.length, first: hit ? { problem: hit[1][0]!, layout: hit[0] } : null };
}

/* --------------------------------------------------------------- notices */

export type NoticeKind = 'stale' | 'failed' | 'keptMine' | 'restored' | 'offline' | 'sending' | 'fix' | 'edited' | 'drills' | 'drift';
export type NoticeTone = 'warning' | 'danger' | 'neutral' | 'success';
export interface NoticeAction {
  id: 'loadLatest' | 'tryAgain' | 'reapply' | 'discard' | 'undo' | 'show';
  label: string;
}
export interface Notice {
  kind: NoticeKind;
  tone: NoticeTone;
  /** `alert` for stale, didn't save and fix; `status` for the rest. */
  role: 'alert' | 'status';
  text: string;
  actions: NoticeAction[];
  /** Sending: the hold's countdown ring and Undo. */
  countdown?: boolean;
  /** Edited since you published: the lines past the two shown, and whether "Tell players what changed" is offered. */
  more?: number;
  tellSwitch?: boolean;
}

export interface NoticeInput {
  status: SaveStatus;
  /** Who saved first, for the stale notice. */
  staleBy?: string | null;
  /** Another coach's save happened while this coach had changes; they are kept (today's bar). */
  keptMine?: boolean;
  /** The page opened on a draft restored from this device. */
  restored?: boolean;
  /** The publish hold is running: what it is sending. */
  sending?: { first: boolean; players: number; notify: number | null; wordingOnly: boolean; committing?: boolean } | null;
  /** The coach tapped Publish and the plan has errors. */
  fix?: FixSummary | null;
  /** Published, and edited since. */
  edited?: { lines: readonly string[]; wordingOnly: boolean } | null;
  drillsFailed?: boolean;
  /** driftLine's words, when published drills changed in the bank. */
  drift?: string | null;
  /** Which device the coach is on, for where unsaved edits wait ("on this phone", A_p_error, A_p_offline). A computer when absent. */
  device?: 'phone' | 'computer';
}

const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

function sendingText(s: NonNullable<NoticeInput['sending']>): string {
  if (!s.first && (s.wordingOnly || s.notify === 0 || s.notify == null)) return 'Republishing. No one will be notified.';
  if (!s.first) return `Sending changes to ${plural(s.notify ?? 0, 'player')}. Tap Undo and nobody hears.`;
  if (s.players === 0) return 'Publishing. There are no players on the plan to tell yet.';
  return `Sending to ${plural(s.players, 'player')}. Tap Undo and nobody hears.`;
}

function fixText(f: FixSummary): string {
  const head = `Fix ${plural(f.count, 'thing')} before publishing.`;
  const rain = f.rain > 0 ? ` ${f.rain} ${f.rain === 1 ? 'is' : 'are'} in the rain plan.` : '';
  return `${head}${rain}${f.first ? ` ${f.first.problem.message}` : ''}`;
}

/**
 * The one notice that holds the slot under the bar. First match wins: stale, didn't save, kept mine, restored draft, offline, sending, fix before
 * publishing, edited since you published, drill bank didn't load, drift. The one exception is the publish hold: Sending keeps the slot for its
 * whole length, and a save problem that starts during it waits and shows after.
 */
export function pickNotice(input: NoticeInput): Notice | null {
  // Once the hold has run out the request is on its way and can't be called back: no Undo, no ring.
  if (input.sending) {
    const live = !input.sending.committing;
    return { kind: 'sending', tone: 'success', role: 'status', text: sendingText(input.sending), actions: live ? [{ id: 'undo', label: 'Undo' }] : [], countdown: live };
  }
  if (input.status === 'stale') {
    // RD-001 States, stale: "Eli saved changes. Yours are kept so you can add them back." Without a name, "Another coach" stands in.
    const who = input.staleBy ? `${input.staleBy} saved changes.` : 'Another coach saved changes.';
    return { kind: 'stale', tone: 'warning', role: 'alert', text: `${who} Yours are kept so you can add them back.`, actions: [{ id: 'loadLatest', label: 'Load latest' }] };
  }
  if (input.status === 'failed') return { kind: 'failed', tone: 'danger', role: 'alert', text: `Didn’t save. Your changes are on this ${input.device ?? 'computer'}. Publish waits until they save.`, actions: [{ id: 'tryAgain', label: 'Try again' }] };
  if (input.keptMine) return { kind: 'keptMine', tone: 'neutral', role: 'status', text: 'Your changes from before the other coach’s save are kept.', actions: [{ id: 'reapply', label: 'Re-apply my changes' }, { id: 'discard', label: 'Discard them' }] };
  if (input.restored) return { kind: 'restored', tone: 'neutral', role: 'status', text: 'Restored your changes', actions: [] };
  if (input.status === 'offline') return { kind: 'offline', tone: 'neutral', role: 'status', text: `You’re offline. Edits save on this ${input.device ?? 'computer'} and sync when you’re back. Publish needs a connection.`, actions: [] };
  if (input.fix && input.fix.count > 0) return { kind: 'fix', tone: 'danger', role: 'alert', text: fixText(input.fix), actions: input.fix.first?.problem.blockId ? [{ id: 'show', label: 'Show' }] : [] };
  if (input.edited) {
    const e = input.edited;
    if (e.wordingOnly) return { kind: 'edited', tone: 'neutral', role: 'status', text: 'Edited since you published. Only wording changed. No one will be notified.', actions: [], tellSwitch: false, more: 0 };
    const shown = e.lines.slice(0, 2).map(sentence).join(' ');
    const more = Math.max(0, e.lines.length - 2);
    return { kind: 'edited', tone: 'neutral', role: 'status', text: `Edited since you published.${shown ? ` ${shown}` : ''}${more ? ` And ${more} more.` : ''}`, actions: more ? [{ id: 'show', label: 'Show' }] : [], tellSwitch: true, more };
  }
  if (input.drillsFailed) return { kind: 'drills', tone: 'neutral', role: 'status', text: 'Part of your drill bank didn’t load. Drills you’ve used still show.', actions: [] };
  if (input.drift) return { kind: 'drift', tone: 'neutral', role: 'status', text: `${input.drift}. Players have it as published until you publish again.`, actions: [] };
  return null;
}

/* ---------------------------------------------------------- length chips */

/** The lengths a block offers as chips. A Stations block's length decides its turns (setStationsLen). */
export function lengthChipsFor(kind: BlockKind): number[] {
  if (kind === 'break') return [5, 10, 15];
  if (kind === 'course' || kind === 'stations') return [30, 45, 60, 75, 90];
  return [10, 15, 20, 30, 45, 60];
}

/** The chips for one block: its kind's, plus its own length when that is not among them, in order. */
export function chipsForBlock(b: PlanBlock): number[] {
  const base = lengthChipsFor(b.kind);
  if (base.length === 0 || base.includes(b.len)) return base;
  return [...base, b.len].sort((x, y) => x - y);
}

/* ------------------------------------------------------------- late rows */

/** "5:00 PM" with a no-break space before the meridiem, so a line never leaves "PM" alone at the start of the next one. */
const clockNoBreak = (at: number, zone: string): string => clock12(at, zone).replace(/\s(?=[AP]M$)/, '\u00a0');

export interface LateLine {
  /** The line under the row. */
  text: string;
  /** The last late row only: the clock its "Extend to 5:20" button names (no AM or PM) and the end that button sets. */
  extend: { label: string; to: Date } | null;
}

/**
 * The words under the last row that runs past the practice's end (A_p_many): the builder's line with the numbers ("Runs to 5:20,
 * 20 min past the end. Shorten a block or move the end time."), and the Extend button's clock (the desk draws the button). The whole-plan CH-17106
 * warning gets no line of its own. With no end on the calendar nothing is late.
 */
export function lateLines(layout: PlanLayout, eventStart: Date, eventEnd: Date | null, zone: string): Map<string, LateLine> {
  const lines = new Map<string, LateLine>();
  if (!eventEnd) return lines;
  const limit = +eventEnd;
  let at = +eventStart;
  const late: Array<{ block: PlanBlock; end: number }> = [];
  for (const block of layout.blocks) {
    at += block.len * 60_000;
    if (at > limit) late.push({ block, end: at });
  }
  // One line for the plan, on its last row, as drawn (A_p_many): the rows before it say nothing, the bar already shows the overrun.
  late.forEach(({ block, end }, i) => {
    if (i < late.length - 1) return;
    const to = dropMeridiem(clock12(end, zone));
    const over = Math.round((end - limit) / 60_000);
    lines.set(block.id, { text: `Runs to ${to}, ${minutesWords(over)} past the end. Shorten a block or move the end time.`, extend: { label: to, to: new Date(end) } });
  });
  return lines;
}

/* ------------------------------------------------------------- hour ticks */

export interface HourTick {
  /** Where it sits along the bar, 0 to 1. */
  at: number;
  label: string;
  /** The start and the end always show; the hours between them drop out at the largest Text Sizes. */
  edge: 'start' | 'mid' | 'end';
}

/**
 * The clock under the session bar: the start, each whole hour between (every second hour on a long day), and the end with its AM or PM.
 * `spanMin` is what the bar draws: the window, or the plan when it runs past it. An hour that would sit on top of an end is left out.
 */
export function hourTicks(eventStart: Date, spanMin: number, zone: string): HourTick[] {
  if (!(spanMin > 0)) return [];
  const start = +eventStart;
  const ticks: HourTick[] = [{ at: 0, label: dropMeridiem(clock12(start, zone)), edge: 'start' }];
  const minute = Number(/:(\d\d)/.exec(clock12(start, zone))?.[1] ?? 0);
  const step = spanMin > 480 ? 120 : 60;
  for (let m = minute === 0 ? step : 60 - minute; m < spanMin; m += step) {
    const at = m / spanMin;
    if (at > 0.1 && at < 0.9) ticks.push({ at, label: dropMeridiem(clock12(start + m * 60_000, zone)), edge: 'mid' });
  }
  ticks.push({ at: 1, label: clockNoBreak(start + spanMin * 60_000, zone), edge: 'end' });
  return ticks;
}

/** The least space between two clocks under the bar, in px. */
const TICK_GAP = 8;

/**
 * Which hours have no room, by index. The start and the end always stand; an hour whose words would come within TICK_GAP of the
 * clock before it, or of the end, is crowded. `widths` are the labels' drawn widths and `track` the bar's, in px. Nothing is
 * crowded before there is a width to read.
 */
export function crowdedTicks(ticks: readonly HourTick[], widths: readonly number[], track: number): number[] {
  if (!(track > 0)) return [];
  const width = (i: number) => widths[i] ?? 0;
  const last = ticks.findIndex((t) => t.edge === 'end');
  const endsAt = last < 0 ? track : track - width(last);
  const first = ticks.findIndex((t) => t.edge === 'start');
  let taken = first < 0 ? -Infinity : width(first);
  const crowded: number[] = [];
  ticks.forEach((t, i) => {
    if (t.edge !== 'mid') return;
    const left = t.at * track - width(i) / 2;
    const right = left + width(i);
    if (left < taken + TICK_GAP || right > endsAt - TICK_GAP) crowded.push(i);
    else taken = right;
  });
  return crowded;
}
