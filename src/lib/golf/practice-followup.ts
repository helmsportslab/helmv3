/**
 * Practice follow-up (RULES F3 own-work completion): the pure parts. No React and no database, so the actions, the loaders
 * and the tests share one rule for "overdue" and one roll-up.
 */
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
