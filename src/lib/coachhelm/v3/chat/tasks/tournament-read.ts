/**
 * CoachHelm chat: what the tournament tasks (`tournament-tasks.ts`, `tournament-edit-tasks.ts`) read and say.
 *
 * The course a coach names, found in the library or said to be missing from it, never guessed between two; a tournament as
 * it stands, round by round, from its own rows and its rounds' calendar events; the tournaments and events already on the
 * same days; and the words for days, rounds and formats, the ones the Tournaments screen uses.
 *
 * Every read is the signed-in session client. A read that fails throws: a card built on it would be a guess.
 */
import 'server-only';
import type { CoachChatContext } from '../context';
import type { ToolContext } from '../engine/tool';
import { normalizeName } from '@/lib/golf/course-library';
import { rangeText, shortDay } from '@/lib/golf/tournaments/dates';
import { tourTable, type GolfTournamentRow, type TourRoundStatus, type TourStartType } from '@/lib/golf/tournaments/db';
import { addDays, instantOf } from './event-edit-tasks';
import { list, plural, wallClock } from './kit';

export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const tournamentHref = (id: string) => `/golf/dashboard/tournaments/${id}`;
const UNREAD = 'just now, so nothing was prepared. Try again in a moment.';

// ---------------------------------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------------------------------

/** The formats Ask can set, with the players and the counting each stands for (rounds-model.ts, COUNTING_OPTIONS and PRESET). A custom count is set in Edit on the tournament. */
export const FORMATS = ['5c4', '6c5', '6c4', 'match', 'medal_match', 'individual'] as const;
export type Format = (typeof FORMATS)[number];
export const FORMAT_LABEL: Record<GolfTournamentRow['format'], string> = { '5c4': '5 play, 4 count', '6c5': '6 play, 5 count', '6c4': '6 play, 4 count', match: 'Match play', medal_match: 'Medal match', individual: 'Individual', custom: 'Custom' };
const COUNTED: Partial<Record<GolfTournamentRow['format'], { players: number; counting: number }>> = { '5c4': { players: 5, counting: 4 }, '6c5': { players: 6, counting: 5 }, '6c4': { players: 6, counting: 4 } };
/** A format's players and counting. The match formats default to 5 and 4, as the form and the database do. */
export const countsOf = (format: GolfTournamentRow['format']): { players: number; counting: number } => COUNTED[format] ?? { players: 5, counting: 4 };
export const formatWords = (format: GolfTournamentRow['format']): string => (COUNTED[format] ? `Stroke play, ${COUNTED[format]!.players} play and ${COUNTED[format]!.counting} count` : FORMAT_LABEL[format]);
export const KINDS = ['regular', 'conference', 'ncaa_regional', 'ncaa_championship', 'exhibition'] as const;
export const KIND_LABEL: Record<(typeof KINDS)[number], string> = { regular: 'Regular', conference: 'Conference', ncaa_regional: 'NCAA regional', ncaa_championship: 'NCAA championship', exhibition: 'Exhibition' };
export const START_TYPES = ['tee_times', 'shotgun', 'two_tees'] as const;
const START_WORDS: Record<TourStartType, string> = { tee_times: '', shotgun: ' shotgun', two_tees: ' off two tees' };

/** "Fri, Jan 22 to Sun 24, 2027": the app's own range, with the year, so a date in another year cannot be misread. */
export const daysWords = (first: string, last: string): string => `${rangeText(first, last)}, ${last.slice(0, 4)}`;
/** "8:00 AM" from a 24-hour "08:00". */
export const clock = (time: string): string => `${Number(time.slice(0, 2)) % 12 || 12}:${time.slice(3)} ${Number(time.slice(0, 2)) < 12 ? 'AM' : 'PM'}`;
export const startWords = (day: string, time: string | null, type: TourStartType = 'tee_times'): string => `${shortDay(day)}, ${time ? `${clock(time)}${START_WORDS[type]}` : 'no time yet'}`;
/** The label of a select's option on an editable card, where the stored value is not a word. */
export const optionWords = (key: string, value: string): string | null => (key === 'format' ? (FORMAT_LABEL[value as Format] ?? null) : key === 'kind' ? (KIND_LABEL[value as (typeof KINDS)[number]] ?? null) : null);

// ---------------------------------------------------------------------------------------------------------------------
// Rounds: their start and their order
// ---------------------------------------------------------------------------------------------------------------------

/** A round's start as the app stores it: an instant for a tee time, and midnight UTC on the day for a round with none (`roundStartAt`, rounds-model.ts). */
export const startOf = (day: string, time: string | null, zone: string): string => (time ? instantOf(day, time, zone).iso : `${day}T00:00:00+00:00`);
/** The database's order (golf_tournament_create_from_calendar, 4d): a round with no time sits at the end of its day, and only two of those may tie. */
const orderKey = (r: { day: string; time: string | null }): string => `${r.day}T${r.time ?? '99:99'}`;
/** The two rounds that are out of order, or null when they all follow. Rounds are given in round order. */
export function outOfOrder(rounds: ReadonlyArray<{ number: number; day: string; time: string | null }>): { round: number; before: number } | null {
  for (let i = 1; i < rounds.length; i += 1) {
    const [a, b] = [rounds[i - 1]!, rounds[i]!];
    if (orderKey(b) < orderKey(a) || (orderKey(b) === orderKey(a) && b.time !== null)) return { round: b.number, before: a.number };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// The course
// ---------------------------------------------------------------------------------------------------------------------

export interface Course {
  /** The library's row, or null for a course saved as the coach typed it. */
  id: string | null;
  name: string;
  /** The line on the card: the name, the town, and anything the coach should check about the match. */
  words: string;
}
interface CourseRow {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
}
const placed = (c: CourseRow): string => [c.name, c.city, c.state].filter(Boolean).join(', ');
const MOST = 8;
/** What a coach adds to a course's name and the library may not have. */
const CLUB_WORDS = /\b(golf|country|club|course|links|resort|gc|cc|g\.c|c\.c)\b\.?/gi;

/** More than one course fits what the coach said. `choices` is for the coach, `message` for the model, which passes an id back. */
export class CourseChoice extends Error {
  constructor(
    message: string,
    readonly choices: string,
  ) {
    super(message);
  }
}

/**
 * The course a coach named. An exact name wins and the near ones are said; the only course that contains the words is taken
 * and said to be the only match; two or more are listed and nothing is chosen. A name the library does not have is saved as
 * typed, as the form allows, unless a course close to it exists: then the coach is asked.
 */
export async function findCourse(ctx: ToolContext, i: { course: string | null; course_id: string | null; course_as_typed: boolean | null }): Promise<Course> {
  const library = () => ctx.sb.from('golf_courses').select('id, name, city, state').is('deleted_at', null);
  if (i.course_id) {
    const { data, error } = await library().eq('id', i.course_id).maybeSingle();
    if (error) throw new Error(`The course library could not be read ${UNREAD}`);
    if (!data) throw new Error('That course is not in the course library any more. Give its name instead.');
    return { id: data.id, name: data.name, words: placed(data) };
  }
  const said = i.course?.replace(/\s+/g, ' ').trim();
  if (!said) throw new Error('Ask the coach which course it is played on.');
  const typed: Course = { id: null, name: said, words: `${said}. It is not in the course library, so it is saved as typed, with no tees or pars.` };
  if (i.course_as_typed) return typed;

  /** Every live course whose name, or whose name as the library compares it ("No. 2" is "2"), contains these words. */
  const containing = async (words: string): Promise<CourseRow[]> => {
    // A comma, a wildcard or a bracket in a name must not reach the filter as anything but a space.
    const safe = words.replace(/[%_*\\,()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (safe.length < 2) return [];
    const key = normalizeName(safe);
    const answers = await Promise.all([library().ilike('name', `%${safe}%`).order('name').limit(MOST + 1), ...(key && key !== safe.toLowerCase() ? [library().ilike('normalized_name', `%${key}%`).order('name').limit(MOST + 1)] : [])]);
    if (answers.some((r) => r.error)) throw new Error(`The course library could not be read ${UNREAD}`);
    return [...new Map(answers.flatMap((r) => (r.data ?? []) as CourseRow[]).map((c) => [c.id, c])).values()];
  };
  const ask = (rows: readonly CourseRow[], lead: string, forCoach: string): never => {
    throw new CourseChoice(
      `${lead}${rows.map((c) => `${placed(c)} [course ${c.id}]`).join('; ')}. Ask the coach which one and pass its course_id, or course_as_typed if it is ${rows.length === 2 ? 'neither' : 'none of them'}.`,
      `${forCoach}${rows.map(placed).join('; ')}. Type the full name.`,
    );
  };

  // The full name first, on its own: among many courses that contain it, the list below would be cut short.
  const [found, full] = await Promise.all([containing(said), normalizeName(said) ? library().eq('normalized_name', normalizeName(said)).limit(MOST + 1) : { data: [], error: null }]);
  if (full.error) throw new Error(`The course library could not be read ${UNREAD}`);
  const exact = [...new Map([...((full.data ?? []) as CourseRow[]), ...found.filter((c) => normalizeName(c.name) === normalizeName(said))].map((c) => [c.id, c])).values()];
  if (exact.length === 1) {
    const near = found.filter((c) => c.id !== exact[0]!.id);
    return { id: exact[0]!.id, name: exact[0]!.name, words: `${placed(exact[0]!)}${near.length ? `. The library also has ${near.slice(0, 3).map(placed).join('; ')}${near.length > 3 ? ' and others' : ''}.` : ''}` };
  }
  if (exact.length > 1) ask(exact.slice(0, MOST), `${plural(exact.length, 'course')} in the library match “${said}”: `, `${plural(exact.length, 'course')} match “${said}”: `);
  if (found.length > MOST) throw new CourseChoice(`More than ${MOST} courses in the library match “${said}”. Ask the coach for the full name or the town.`, `More than ${MOST} courses match “${said}”. Type the full name.`);
  if (found.length > 1) ask(found, `${plural(found.length, 'course')} in the library match “${said}”: `, `${plural(found.length, 'course')} match “${said}”: `);
  if (found.length === 1) return { id: found[0]!.id, name: found[0]!.name, words: `${placed(found[0]!)}. The only match for “${said}” in the course library.` };
  const shorter = said.replace(CLUB_WORDS, ' ').replace(/\s+/g, ' ').trim();
  const close = shorter.length > 2 && shorter !== said ? await containing(shorter) : [];
  if (close.length) ask(close.slice(0, MOST), `“${said}” is not in the course library by that name. Close to it: `, `“${said}” is not in the course library by that name. Close to it: `);
  return typed;
}

// ---------------------------------------------------------------------------------------------------------------------
// A tournament as it stands
// ---------------------------------------------------------------------------------------------------------------------

export interface RoundNow {
  event_id: string;
  number: number;
  status: TourRoundStatus | 'cancelled';
  start_type: TourStartType;
  course_id: string | null;
  title: string;
  start_time: string;
  all_day: boolean;
  location: string | null;
  /** The round's calendar event is cancelled. */
  cancelled: boolean;
  /** The round asks for replies, which is when the app tells its players of a change. */
  asks: boolean;
  scored: boolean;
  day: string;
  time: string | null;
}
export interface TournamentNow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  course_id: string | null;
  format: GolfTournamentRow['format'];
  players: number;
  kind: GolfTournamentRow['event_kind'];
  host: string | null;
  results_url: string | null;
  version: number;
  locked: boolean;
  /** Players in a counting seat of the saved lineup. */
  seated: number;
  rounds: RoundNow[];
}

/** The tournament, only on the coach's own team, with every round's own row and calendar event. */
export async function readTournament(ctx: ToolContext, who: CoachChatContext, id: string, zone: string): Promise<TournamentNow> {
  const unread = () => new Error(`The tournament could not be read ${UNREAD}`);
  const { data: t, error } = await tourTable(ctx.sb, 'golf_tournaments').select('id, team_id, name, start_date, end_date, course_id, format, players_per_team, event_kind, host, results_url, version, lineup_locked_at').eq('id', id).eq('team_id', who.team_id).maybeSingle();
  if (error) throw unread();
  if (!t || t.team_id !== who.team_id) throw new Error('That tournament is not one of your team’s. Find it with get_tournaments first.');
  const [rounds, entries] = await Promise.all([
    tourTable(ctx.sb, 'golf_tournament_rounds').select('round_event_id, round_number, status, start_type, course_id').eq('tournament_id', t.id).order('round_number'),
    tourTable(ctx.sb, 'golf_tournament_entries').select('player_id, role').eq('tournament_id', t.id),
  ]);
  if (rounds.error || entries.error) throw unread();
  const ids = (rounds.data ?? []).map((r) => r.round_event_id);
  const [events, scores] = await Promise.all([
    ctx.sb.from('golf_events').select('id, title, start_time, all_day, location, status, requires_rsvp').in('id', ids),
    tourTable(ctx.sb, 'golf_tournament_player_rounds').select('round_event_id, round_id, entered_total').in('round_event_id', ids),
  ]);
  if (events.error || scores.error) throw unread();
  const eventOf = new Map((events.data ?? []).map((e) => [e.id, e]));
  const scored = new Set((scores.data ?? []).filter((s) => s.round_id !== null || s.entered_total !== null).map((s) => s.round_event_id));
  const shaped = (rounds.data ?? []).map((r): RoundNow => {
    const e = eventOf.get(r.round_event_id);
    // A round without its event is a read that came back short (the row references it): no card is built on it.
    if (!e) throw unread();
    const allDay = e.all_day === true;
    const at = allDay ? { date: e.start_time.slice(0, 10), time: null } : wallClock(e.start_time, zone);
    return { event_id: r.round_event_id, number: r.round_number, status: r.status, start_type: r.start_type, course_id: r.course_id, title: e.title, start_time: e.start_time, all_day: allDay, location: e.location, cancelled: e.status === 'cancelled', asks: e.requires_rsvp === true, scored: scored.has(r.round_event_id), day: at.date, time: at.time };
  });
  return {
    id: t.id,
    name: t.name,
    start_date: t.start_date,
    end_date: t.end_date,
    course_id: t.course_id,
    format: t.format,
    players: t.players_per_team,
    kind: t.event_kind,
    host: t.host,
    results_url: t.results_url,
    version: Number(t.version),
    locked: t.lineup_locked_at !== null && t.lineup_locked_at !== undefined,
    seated: (entries.data ?? []).filter((e) => e.role === 'lineup').length,
    rounds: shaped.sort((a, b) => a.number - b.number),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// What is already on those days
// ---------------------------------------------------------------------------------------------------------------------

export interface Listed {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  /** Every one of its rounds is cancelled. Read only for a tournament of the same name. */
  cancelled: boolean;
}
export interface OnThoseDays {
  /** Tournaments of the team with this name, on these days or within a season of them. */
  same: Listed[];
  /** The team's other tournaments that share a day with this one. */
  others: Listed[];
  /** Calendar events of the kind "tournament" on those days that no tournament tracks. */
  untracked: string[];
}
/** How far either side of the dates a tournament of the same name still looks like the same one: a season, and not last year's. */
const NEARBY_DAYS = 120;
export const sameName = (a: string, b: string): boolean => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

/** What the team already has under this name and on these days, from Tournaments and from the calendar. */
export async function onThoseDays(ctx: ToolContext, who: CoachChatContext, name: string, first: string, last: string): Promise<OnThoseDays> {
  const unread = () => new Error(`What is already on those days could not be read ${UNREAD}`);
  const [tours, events] = await Promise.all([
    tourTable(ctx.sb, 'golf_tournaments').select('id, name, start_date, end_date').eq('team_id', who.team_id).lte('start_date', addDays(last, NEARBY_DAYS)).gte('end_date', addDays(first, -NEARBY_DAYS)).order('start_date').limit(100),
    ctx.sb.from('golf_events').select('id, title, status').eq('team_id', who.team_id).eq('event_type', 'tournament').gte('start_time', `${first}T00:00:00`).lte('start_time', `${last}T23:59:59`).limit(50),
  ]);
  if (tours.error || events.error) throw unread();
  const live = (events.data ?? []).filter((e) => e.status !== 'cancelled');
  const all = tours.data ?? [];
  const alike = all.filter((t) => sameName(t.name, name));
  const [tracked, theirs] = await Promise.all([
    live.length ? tourTable(ctx.sb, 'golf_tournament_rounds').select('round_event_id').in('round_event_id', live.map((e) => e.id)) : { data: [], error: null },
    alike.length ? tourTable(ctx.sb, 'golf_tournament_rounds').select('round_event_id, tournament_id').in('tournament_id', alike.map((t) => t.id)) : { data: [], error: null },
  ]);
  if (tracked.error || theirs.error) throw unread();
  const roundsOf = theirs.data ?? [];
  const { data: states, error } = roundsOf.length ? await ctx.sb.from('golf_events').select('id, status').in('id', roundsOf.map((r) => r.round_event_id)) : { data: [], error: null };
  if (error) throw unread();
  const off = new Set((states ?? []).filter((e) => e.status === 'cancelled').map((e) => e.id));
  const listed = (t: (typeof all)[number]): Listed => {
    const rounds = roundsOf.filter((r) => r.tournament_id === t.id);
    return { id: t.id, name: t.name, start_date: t.start_date, end_date: t.end_date, cancelled: rounds.length > 0 && rounds.every((r) => off.has(r.round_event_id)) };
  };
  const ids = new Set((tracked.data ?? []).map((r) => r.round_event_id));
  return {
    same: alike.map(listed),
    others: all.filter((t) => !alike.includes(t) && t.start_date <= last && t.end_date >= first).map(listed),
    untracked: [...new Set(live.filter((e) => !ids.has(e.id)).map((e) => e.title))],
  };
}

/** The lines a coach reads before adding one more: a tournament that looks like this one first, then what shares its days. */
export function alreadyThere(there: OnThoseDays): string[] {
  const one = there.untracked.length === 1;
  return [
    ...there.same.map((t) => `${t.name}, ${daysWords(t.start_date, t.end_date)}, is already in Tournaments${t.cancelled ? ', cancelled. It can be restored instead of adding' : '. This adds'} a second one.`),
    ...there.others.map((t) => `${t.name}, ${daysWords(t.start_date, t.end_date)}, is on some of the same days.`),
    ...(there.untracked.length
      ? [`${list(there.untracked.map((t) => `“${t}”`))} ${one ? 'is' : 'are'} on the calendar as ${one ? 'a tournament' : 'tournaments'} on those days and ${one ? 'is' : 'are'} not tracked. This adds new rounds beside ${one ? 'it' : 'them'}; to turn ${one ? 'that event' : 'one of them'} into the tournament, open it on the Calendar and switch on Track in Tournaments.`]
      : []),
  ];
}
