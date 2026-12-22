import { addDays, COACH_WHO, dayNum, dowOf, findOverlaps, monthName, type ChCalEvent, type ChCalPerson } from './model';

/** CAL-3: one event of the week being copied, and whether it can be. The server decides again (copy-week.ts). */
export interface ChCopyRow {
  e: ChCalEvent;
  can: boolean;
  /** Why it can't be ticked, in the coach's words. */
  why?: string;
  /** Ticked when the sheet opens: practices are, meetings and others aren't. */
  on: boolean;
}

/** "Tue, Dec 8": the day, short, as the sheet names it. */
const mon = (d: string) => monthName(d).slice(0, 3);
const short = (d: string) => `${dowOf(d)}, ${mon(d)} ${dayNum(d)}`;

/**
 * CAL-3: the week's events the sheet lists, in order. Classes, busy time and cancelled events aren't listed; rounds,
 * trips and a series' days are, but can't be ticked (Tournaments owns rounds, P-5; a series already repeats). A run
 * over several days is listed once, in the week it starts.
 */
export function copyRows(events: ChCalEvent[], weekStart: string): ChCopyRow[] {
  const end = addDays(weekStart, 6);
  const seen = new Set<string>();
  const rows: ChCopyRow[] = [];
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? -1) - (b.start ?? -1))) {
    const from = e.span?.from ?? e.date;
    if (from < weekStart || from > end || seen.has(e.id)) continue;
    if (e.type === 'class' || e.type === 'busy' || e.busyOnly || e.cancelled) continue;
    seen.add(e.id);
    const why =
      e.type === 'tournament' || e.type === 'qualifier' || e.round
        ? 'Rounds stay with Tournaments'
        : e.type === 'travel'
          ? 'Trips aren’t copied'
          : e.seriesId
            ? 'Part of a series, which already repeats'
            : !e.canEdit
              ? 'You can’t edit this one'
              : undefined;
    rows.push({ e: e.span ? { ...e, date: e.span.from } : e, can: !why, why, on: !why && e.type === 'practice' });
  }
  return rows;
}

/** An event moved `days` on: its day and a run's days, with no replies (a copy starts unanswered). */
export function movedBy(e: ChCalEvent, days: number, id = e.id): ChCalEvent {
  return {
    ...e,
    id,
    date: addDays(e.date, days),
    span: e.span ? { ...e.span, from: addDays(e.span.from, days), to: addDays(e.span.to, days) } : e.span,
    rsvp: {},
    cancelled: false,
  };
}

/**
 * CAL-3: where each chosen copy would clash in the week it lands on, in words ("Overlaps Priya · STAT 201 on Tue 8 Dec"),
 * by the source event's id. The editor's own check (findOverlaps) against that week's classes, busy time and events.
 */
export function copyClashes(events: ChCalEvent[], chosen: ChCalEvent[], people: Map<string, ChCalPerson>): Map<string, string> {
  const tag = (id: string) => `copy:${id}`;
  const copies = chosen.map((e) => movedBy(e, 7, tag(e.id)));
  const days = new Set(copies.map((c) => c.date));
  const byId = new Map(events.map((e) => [e.id, e]));
  const there = events.filter((e) => days.has(e.date));
  const words = new Map<string, string[]>();
  for (const o of findOverlaps([...there, ...copies])) {
    const mine = o.eventId.startsWith('copy:') ? o.eventId : o.withId.startsWith('copy:') ? o.withId : null;
    if (!mine) continue;
    const otherId = mine === o.eventId ? o.withId : o.eventId;
    if (otherId.startsWith('copy:')) continue;
    const other = byId.get(otherId);
    const copy = copies.find((c) => c.id === mine)!;
    const what = o.who === COACH_WHO ? 'your busy time' : `${(people.get(o.who)?.name ?? 'A player').split(' ')[0]} · ${other?.title ?? 'another event'}`;
    const src = mine.slice('copy:'.length);
    words.set(src, [...(words.get(src) ?? []), `${what} on ${short(copy.date)}`]);
  }
  return new Map([...words].map(([id, w]) => [id, `Overlaps ${w[0]}${w.length > 1 ? ` and ${w.length - 1} more` : ''}`]));
}

/** The two weeks, as the sheet names them: "Sun, Nov 29 – Sat, Dec 5 to Sun, Dec 6 – Sat 12". */
export function copyWeeksLine(weekStart: string): string {
  const range = (s: string) => {
    const e = addDays(s, 6);
    return mon(s) === mon(e) ? `${short(s)} – ${dowOf(e)} ${dayNum(e)}` : `${short(s)} – ${short(e)}`;
  };
  return `${range(weekStart)} to ${range(addDays(weekStart, 7))}`;
}
