import type { ChClock } from '../../../../lib/clock-cookie';
import { clockFromMinutes } from '../../../../lib/clock-format';
import { plural } from '../../../../lib/plural';

/**
 * The arithmetic of the time sheet (option A, BUILD step 9): minutes in a day, "5:30 PM", a length in words, a move that keeps the
 * length, and the first event on the day a new time would run into. Pure, so the sheet and its tests share it.
 */
export interface DaySlot {
  title: string;
  from: number;
  to: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const minutesOf = (hm: string): number => {
  const [h, m] = hm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
export const hmOf = (minutes: number): string => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** 17:30 → "5:30 PM"; a whole hour drops its zero ("6 PM"). In 24 hours, "17:30". */
export function clockWords(minutes: number, clock: ChClock = '12'): string {
  if (clock === '24') return clockFromMinutes(minutes, clock);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 180 → "3 hours", 150 → "2 hours 30 min", 45 → "45 min". */
export function lengthWords(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h ? `${plural(h, 'hour')}` : '';
  return [hours, m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}

/** Moving the start moves the end by the same amount, so the length stays. Null when that would run past midnight. */
export function keepLength(start: string, end: string, nextStart: string): { start: string; end: string } | null {
  const length = minutesOf(end) - minutesOf(start);
  const to = minutesOf(nextStart) + length;
  return length > 0 && to < 24 * 60 ? { start: nextStart, end: hmOf(to) } : null;
}

/** The first event on the day that overlaps [start, end), and for how many minutes. */
export function clashOf(slots: readonly DaySlot[], start: number, end: number): { slot: DaySlot; overlap: number } | null {
  const hit = [...slots].sort((a, b) => a.from - b.from).find((s) => s.from < end && s.to > start);
  return hit ? { slot: hit, overlap: Math.min(end, hit.to) - Math.max(start, hit.from) } : null;
}

/** "Mon 2 to 5 PM": a time range in the words the card uses. Both ends say AM or PM only when they differ. */
export function rangeWords(start: number, end: number, clock: ChClock = '12'): string {
  const a = clockWords(start, clock);
  const b = clockWords(end, clock);
  if (clock === '24') return `${a} to ${b}`;
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`;
}
