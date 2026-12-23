/**
 * Practice follow-up (RULES F3 own-work completion, F4 make-ups): the pure parts. No React and no database, so the actions,
 * the loaders and the tests share one rule for "overdue", one roll-up and one make-up body.
 */
import { gridOf, type PlanBlock, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';

/** The calendar day an instant falls on in a zone, as YYYY-MM-DD. */
export function localDay(at: Date | number, zone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The zone's offset from UTC at an instant, in minutes (New York in winter: -300). */
function offsetMinutes(at: number, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const wall = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'), n('second'));
  return Math.round((wall - (at - (at % 1000))) / 60_000);
}

/**
 * The instant a local calendar day ends in a zone: the next day's local midnight. Not "start + 24 hours": the day a clock
 * changes is 23 or 25 hours long. Midnight itself always exists in US zones (the change is at 2 AM).
 */
export function endOfLocalDay(ymd: string, zone: string): Date {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d + 1, 0, 0, 0);
  // Two passes: the offset at the guess, then the offset at the corrected instant (they differ only across a change).
  let at = guess - offsetMinutes(guess, zone) * 60_000;
  at = guess - offsetMinutes(at, zone) * 60_000;
  return new Date(at);
}

/** RULES F3: own work is overdue once the practice day is over, in the team's zone. */
export function isPracticeDayOver(eventStart: Date, zone: string, now: Date | number = Date.now()): boolean {
  return +now >= +endOfLocalDay(localDay(eventStart, zone), zone);
}

/** RULES F4: a make-up is overdue once its due day is over, in the team's zone, and it isn't done. */
export function isMakeupOverdue(m: { dueOn: string; completedAt: string | null }, zone: string, now: Date | number = Date.now()): boolean {
  return !m.completedAt && +now >= +endOfLocalDay(m.dueOn, zone);
}

export type OwnWorkState = 'done' | 'overdue' | 'not_started' | 'started';
export interface OwnWorkPlayer {
  playerId: string;
  done: number;
  of: number;
  state: OwnWorkState;
}

/**
 * The coach's roll-up. Counted against the live version's lines: a player with at least one line is one of `of`, and is done
 * only when every one of their live lines is done. A mark on a block no longer in the live version counts for nothing.
 * `notDone` is everyone else, in roster order as given by `lines`.
 */
export function ownWorkRollUp(lines: ReadonlyArray<{ player_id: string; block_id: string }>, marks: ReadonlyArray<{ player_id: string; block_id: string }>, dayOver: boolean): { done: number; of: number; players: OwnWorkPlayer[]; notDone: OwnWorkPlayer[] } {
  const marked = new Set(marks.map((m) => `${m.player_id}:${m.block_id}`));
  const by = new Map<string, { done: number; of: number }>();
  for (const l of lines) {
    const c = by.get(l.player_id) ?? { done: 0, of: 0 };
    c.of += 1;
    if (marked.has(`${l.player_id}:${l.block_id}`)) c.done += 1;
    by.set(l.player_id, c);
  }
  const players = [...by].map(([playerId, c]): OwnWorkPlayer => ({ playerId, ...c, state: c.done === c.of ? 'done' : dayOver ? 'overdue' : c.done > 0 ? 'started' : 'not_started' }));
  const notDone = players.filter((p) => p.state !== 'done');
  return { done: players.length - notDone.length, of: players.length, players, notDone };
}

/** A make-up's title: "Make-up · Tuesday short game", within the 80 characters a plan title may have. */
export const makeupTitle = (source: string): string => `Make-up · ${source.trim() || 'Practice'}`.slice(0, 80).trim();

/**
 * RULES F4: a make-up from the live version of a plan, for one player who missed it. Only what that player would have done:
 * - team blocks as they are;
 * - each station their group was at, in rotation order, as a block of its own (a solo plan has no groups);
 * - a Course block only if they were in it, paired with nobody;
 * - Own work with their own line only.
 * Breaks and other groups' stations go. The body names no other player anywhere, and passes the database's solo check
 * (`golf_practice_plan_check_body(..., true)`): one player, no groups, no group ids, no grid. Pass the live body with this
 * player's Own work line put back (`withOwnLines`). `null` when nothing is left to do.
 */
export function buildMakeupBody(live: PlanBodyV2, playerId: string): PlanBodyV2 | null {
  const group = live.groups.find((g) => g.players.includes(playerId)) ?? null;
  const blocks: PlanBlock[] = [];
  for (const b of live.variants.main.blocks) {
    if (b.kind === 'team') blocks.push({ ...b });
    else if (b.kind === 'own') blocks.push({ ...b, lines: b.lines[playerId] ? { [playerId]: b.lines[playerId]! } : {} });
    else if (b.kind === 'course') {
      // They play it alone, whoever they were paired with, or nobody (PRAC-C21): the holes are still theirs to make up.
      blocks.push({ ...b, pairings: b.pairings.length ? [{ teeMin: 0, players: [playerId] }] : [] });
    } else if (b.kind === 'stations' && group) {
      gridOf(b).forEach((row, t) => {
        const s = b.stations[row.indexOf(group.id)];
        if (!s) return;
        blocks.push({ id: `${b.id}-${t + 1}`.slice(0, 64), kind: 'team', title: s.place || b.title, len: b.turnMin, coach: s.coach, note: s.note, place: s.place, drill: s.drill });
      });
    }
  }
  if (!blocks.length) return null;
  return { v: 2, focus: live.focus, notes: live.notes, place: live.place, arrivalBufferMin: 0, bring: live.bring, players: [playerId], groups: [], variants: { main: { blocks }, rain: null } };
}

/** "due Fri", "due today", "due tomorrow", or the date past a week, in the team's zone. */
export function dueWords(dueOn: string, zone: string, now: Date | number = Date.now()): string {
  const today = localDay(now, zone);
  const tomorrow = localDay(+endOfLocalDay(today, zone) + 60_000, zone);
  if (dueOn === today) return 'due today';
  if (dueOn === tomorrow) return 'due tomorrow';
  const at = new Date(`${dueOn}T12:00:00Z`);
  const days = Math.round((+at - +new Date(`${today}T12:00:00Z`)) / 86_400_000);
  const fmt = days > 0 && days < 7 ? { weekday: 'short' as const } : { month: 'short' as const, day: 'numeric' as const };
  return `due ${new Intl.DateTimeFormat('en-US', { ...fmt, timeZone: 'UTC' }).format(at)}`;
}
