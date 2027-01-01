import { calendarFor, localDay, periodAt, RECRUITING_SEASON, type ChDivision, type ChPeriodKind, type ChProgramGender } from './recruiting-calendar';
import { CH_STAGES, isNextStepLate, isPastClass, nextStepKind, type ChProspect, type ChStage } from './recruiting-shape';
import { formatWith } from '../lib/dates';
import { plural } from '../lib/plural';

/**
 * What Recruiting's cards say, worked out from what the page already holds: whom the coach owes something next, the
 * classes being built, where today falls in the recruiting calendar, and a prospect's notes as a log. Rules only.
 */

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);

// ── Up next ────────────────────────────────────────────────────────────────

export type ChUpNext =
  /** A step with a day. `days` is negative once the day has passed. */
  | { kind: 'dated'; p: ChProspect; label: string; day: string; days: number; late: boolean }
  /** A step written down with no day yet. */
  | { kind: 'undated'; p: ChProspect; label: string }
  /** Offered or being recruited, with no step at all. */
  | { kind: 'unplanned'; p: ChProspect };

/**
 * Whom the coach owes something, in the order it is owed: overdue, then the soonest day, then steps with no day, then the
 * serious prospects (Offered before Recruiting) with nothing planned. A committed prospect counts only while a day is ahead.
 */
export function upNext(list: readonly ChProspect[], now: Date, tz?: string): ChUpNext[] {
  const today = localDay(now, tz).day;
  const dated: Extract<ChUpNext, { kind: 'dated' }>[] = [];
  const undated: ChUpNext[] = [];
  const unplanned: Extract<ChUpNext, { kind: 'unplanned' }>[] = [];
  for (const p of list) {
    const label = p.nextStepLabel?.trim();
    if (p.nextStepDate) {
      if (p.stage === 'committed' && p.nextStepDate < today) continue;
      dated.push({ kind: 'dated', p, label: label || 'Next step', day: p.nextStepDate, days: daysBetween(today, p.nextStepDate), late: isNextStepLate(p, now, tz) });
    } else if (label) {
      if (p.stage !== 'committed') undated.push({ kind: 'undated', p, label });
    } else if (p.stage === 'offered' || p.stage === 'recruiting') unplanned.push({ kind: 'unplanned', p });
  }
  dated.sort((a, b) => a.days - b.days || a.p.name.localeCompare(b.p.name));
  unplanned.sort((a, b) => Number(b.p.stage === 'offered') - Number(a.p.stage === 'offered') || a.p.updatedAt.localeCompare(b.p.updatedAt));
  return [...dated, ...undated, ...unplanned];
}

/** "3 days overdue", "Today", "Tomorrow", "In 5 days", "In 3 weeks". */
export function dayAway(days: number): string {
  if (days < 0) return `${plural(-days, 'day')} overdue`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return days < 21 ? `In ${days} days` : days < 70 ? `In ${Math.round(days / 7)} weeks` : `In ${Math.round(days / 30.4)} months`;
}

/** The month and the day a date plate shows, for a yyyy-mm-dd day. */
export function plateOf(day: string): { month: string; day: string } {
  const d = new Date(`${day}T12:00:00Z`);
  return { month: formatWith(d, { timeZone: 'UTC', month: 'short' }), day: String(d.getUTCDate()) };
}

// ── Classes ────────────────────────────────────────────────────────────────

export interface ChClassLine {
  year: number;
  total: number;
  /** One per prospect, the closest to the team first. */
  stages: ChStage[];
  committed: number;
  /** Players on the roster who finish that year; null when the roster could not be read. */
  leaving: number | null;
}

const CLOSEST: readonly ChStage[] = [...CH_STAGES].reverse().map((s) => s.value);

/**
 * A line for each class with a prospect in it, and for each year players leave that is still ahead, soonest first: a year
 * somebody graduates and nobody is being recruited for is the gap worth seeing. Classes already gone come after. `unknown` counts prospects with no year.
 */
export function classLines(list: readonly ChProspect[], leaving: Record<number, number> | undefined, now: Date, tz?: string): { lines: ChClassLine[]; unknown: number } {
  const years = new Set<number>();
  let unknown = 0;
  for (const p of list) {
    if (p.classYear) years.add(p.classYear);
    else unknown += 1;
  }
  for (const y of Object.keys(leaving ?? {}).map(Number)) if (!isPastClass(y, now, tz)) years.add(y);
  const lines = [...years]
    .sort((a, b) => Number(isPastClass(a, now, tz)) - Number(isPastClass(b, now, tz)) || a - b)
    .map((year) => {
      const inClass = list.filter((p) => p.classYear === year);
      return {
        year,
        total: inClass.length,
        stages: CLOSEST.flatMap((s) => inClass.filter((p) => p.stage === s).map(() => s)),
        committed: inClass.filter((p) => p.stage === 'committed').length,
        leaving: leaving ? (leaving[year] ?? 0) : null,
      };
    });
  return { lines, unknown };
}

// ── Gone quiet ─────────────────────────────────────────────────────────────

export const QUIET_DAYS = 30;
/** Prospects still in play whose row nobody has changed in 30 days. A committed prospect has nothing left to chase. */
export function quietIn(list: readonly ChProspect[], stage: ChStage, now: Date): number {
  if (stage === 'committed') return 0;
  return list.filter((p) => p.stage === stage && now.getTime() - Date.parse(p.updatedAt) >= QUIET_DAYS * DAY).length;
}

// ── The season as a track ──────────────────────────────────────────────────

export interface ChSeasonTrack {
  /** Each stretch as shares of the season, 0 to 100. Gaps between them are days with no golf period. */
  parts: Array<{ kind: ChPeriodKind; from: number; width: number }>;
  today: number;
  months: Array<{ label: string; at: number }>;
  /** The period after today's, and how many days off it starts. */
  coming: Array<{ kind: ChPeriodKind; from: string; days: number }>;
}

const SEASON_DAYS = daysBetween(RECRUITING_SEASON.from, RECRUITING_SEASON.to) + 1;
/** The first of every third month, from the one the season opens in. */
const SEASON_MONTHS = [0, 3, 6, 9].map((n) => new Date(Date.UTC(Number(RECRUITING_SEASON.from.slice(0, 4)), Number(RECRUITING_SEASON.from.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 10));
const at = (day: string) => (daysBetween(RECRUITING_SEASON.from, day) * 100) / SEASON_DAYS;

/** Today's place in the season's periods; null where the rule books set none, the program isn't known, or the day is outside them. */
export function seasonTrack(division: ChDivision | null, gender: ChProgramGender | null, now: Date, tz?: string): ChSeasonTrack | null {
  if (!division) return null;
  // With the program's gender unknown, only a calendar both share is drawn.
  const cal = calendarFor(division, gender ?? 'mens');
  if (!cal || cal.calendar === 'none' || (!gender && cal !== calendarFor(division, 'womens'))) return null;
  const today = localDay(now, tz);
  if (today.day < RECRUITING_SEASON.from || today.day > RECRUITING_SEASON.to) return null;
  const current = periodAt(cal.periods, today);
  const coming = cal.periods.filter((p) => p !== current && p.from >= today.day).slice(0, 3);
  return {
    parts: cal.periods.map((p) => ({ kind: p.kind, from: at(p.from), width: ((daysBetween(p.from, p.to) + 1) * 100) / SEASON_DAYS })),
    today: at(today.day),
    months: SEASON_MONTHS.map((day) => ({ label: plateOf(day).month, at: at(day) })),
    coming: coming.map((p) => ({ kind: p.kind, from: p.from, days: daysBetween(today.day, p.from) })),
  };
}

/** The soonest visit still to come, and the period its day falls in: a visit planned inside a dead period is the one to move. */
export function visitAhead(list: readonly ChProspect[], division: ChDivision | null, gender: ChProgramGender | null, now: Date, tz?: string): { p: ChProspect; label: string; day: string; period: ChPeriodKind } | null {
  const cal = division && gender && calendarFor(division, gender);
  if (!cal || cal.calendar === 'none') return null;
  for (const x of upNext(list, now, tz)) {
    if (x.kind !== 'dated' || x.days < 0 || nextStepKind(x.label) !== 'visit') continue;
    const period = periodAt(cal.periods, { day: x.day, minutes: 720 });
    return period && { p: x.p, label: x.label, day: x.day, period: period.kind };
  }
  return null;
}

/** How many calendar days off a yyyy-mm-dd day is; negative once it has passed. */
export const daysUntil = (day: string, now: Date, tz?: string) => daysBetween(localDay(now, tz).day, day);
/** How many calendar days ago a moment was, in the coach's own days. */
export const daysSince = (iso: string, now: Date, tz?: string) => Math.max(0, daysBetween(localDay(new Date(iso), tz).day, localDay(now, tz).day));

// ── Notes as a log ─────────────────────────────────────────────────────────

export interface ChNoteEntry {
  /** "Dec 23, 2026", or null for words written before notes were dated. */
  day: string | null;
  by: string | null;
  text: string;
}

const NOTED = /^([A-Z][a-z]{2} \d{1,2}, \d{4})(?: · ([^:\n]+))?: ([\s\S]+)$/;

/**
 * The notes as the page wrote them (`notedLine`), taken apart at their blank lines. A paragraph with no heading of its own
 * keeps none: it may be the rest of the note above or words typed in Edit, and it is never put in a coach's name by guess.
 */
export function noteLog(notes: string | null): ChNoteEntry[] {
  return (notes ?? '')
    .split(/\n{2,}/)
    .filter((t) => t.trim())
    .map((t) => {
      const m = NOTED.exec(t);
      return m ? { day: m[1]!, by: m[2]?.trim() ?? null, text: m[3]! } : { day: null, by: null, text: t };
    });
}
