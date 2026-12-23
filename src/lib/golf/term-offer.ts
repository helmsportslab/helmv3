import { TERM_WINDOWS } from './semester';

/** A term's usual dates, and which term a coach is asked to date next. Read by the Term sheet and by Coach Home's class line. */
type TermDates = { classesStart: string; classesEnd: string; examsEnd: string };

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** "Fall 2026" to its usual window, or null when the label names no season and year. */
export function suggestedDates(label: string): TermDates | null {
  const m = /\b(spring|summer|fall|autumn|winter)\s+(\d{4})\b/i.exec(label);
  if (!m) return null;
  const season = (m[1]!.toLowerCase() === 'autumn' ? 'fall' : m[1]!.toLowerCase()) as keyof typeof TERM_WINDOWS;
  const year = Number(m[2]);
  const start = TERM_WINDOWS[season].start(year);
  const end = TERM_WINDOWS[season].end(year);
  const classesEnd = dayNumber(end) - 7 >= dayNumber(start) + 27 ? addDays(end, -7) : end;
  return { classesStart: start, classesEnd, examsEnd: end };
}

/** What the usual dates or the team's saved ones say about a term, for `termToOffer`. */
type SavedTerm = Pick<TermDates, 'classesStart' | 'examsEnd'> & { label: string };
const termKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The term Home asks the coach to date: the first one the team's classes are in that has not ended and has no saved
 * dates. By date, never by how many classes are in it: in December most are still last fall's. A term is
 * saved when one with its name is, or one under another name that holds the middle of its usual weeks. Null when none is left to ask for.
 */
export function termToOffer(labels: readonly string[], saved: readonly SavedTerm[], todayIso: string): string | null {
  const names = new Set(saved.map((t) => termKey(t.label)));
  const open = labels.flatMap((label) => {
    if (names.has(termKey(label))) return [];
    const dates = suggestedDates(label);
    // A label with no season and year can't be called over: it is asked for after the ones that can be placed.
    if (!dates) return [{ label, start: '9999' }];
    const over = dates.examsEnd < todayIso;
    const middle = addDays(dates.classesStart, Math.round((dayNumber(dates.examsEnd) - dayNumber(dates.classesStart)) / 2));
    const same = saved.some((t) => t.classesStart <= middle && middle <= t.examsEnd);
    return over || same ? [] : [{ label, start: dates.classesStart }];
  });
  return open.sort((a, b) => a.start.localeCompare(b.start))[0]?.label ?? null;
}
