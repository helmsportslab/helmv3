/**
 * The board's pure reads (RD-003, docs/clubhouse/team-hub): what each tile says, worked out from what the hub already
 * holds. Nothing here draws or writes, so every figure is pinned by a test (board/__tests__/board-model.test.ts).
 */
import type { ChHubAnnouncement, ChHubDay, ChHubFile, ChHubTask, ChHubTrip, ChTeamHub } from '../../../data/hub';
import type { ChHubRound } from '../../../data/hub-rounds-shape';
import { changeTone, formatSigned, formatToPar, MINUS } from '../../../lib/format';
import { plural } from '../../../lib/plural';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "Oct 14" from a `YYYY-MM-DD`: a date starts with its month (#3134), and no time zone moves it. */
export function monthDay(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-');
  const month = MONTHS[Number(m) - 1];
  return month && d ? `${month} ${Number(d)}` : iso;
}

/** What a round's slip says, in the words it prints. */
export interface SlipView {
  id: string;
  /** The title line: the player (coach) or the course (player). */
  title: string;
  /** The second line: course and tees for a coach, tees alone for a player. */
  sub: string;
  date: string;
  toPar: string;
  /** Under par is the accent; par and over are ink. */
  under: boolean;
  strokes: string | null;
  strip: ChHubRound['greensStrip'];
  greens: string | null;
  putts: string;
  sg: string;
  /** The sign of the strokes gained, for its colour and its bar. */
  sgSign: -1 | 0 | 1;
  /** `is-gain` for a gain that shows (changeTone), else none: a loss and a figure that rounds to zero stay plain. */
  sgTone: '' | 'is-gain';
  /** A round with neither a strip nor a greens count: it says so where the strip goes. */
  asTotal: boolean;
  posted: string;
}

export function slipView(r: ChHubRound, coach: boolean): SlipView {
  const sub = [coach ? r.course : null, r.tee].filter(Boolean).join(' · ');
  return {
    id: r.id,
    title: coach ? r.player : r.course,
    sub: sub || (coach ? r.course : ''),
    date: monthDay(r.date),
    toPar: r.toPar == null ? '—' : formatToPar(r.toPar),
    under: r.toPar != null && r.toPar < 0,
    strokes: r.score == null ? null : `${r.score} strokes`,
    strip: r.greensStrip,
    greens: r.greens ? `${r.greens.hit} of ${r.greens.of} greens` : null,
    putts: r.putts == null ? '—' : String(r.putts),
    sg: r.sg == null ? '—' : formatSigned(r.sg, 1),
    sgSign: r.sg == null || Math.abs(r.sg) < 0.05 ? 0 : r.sg > 0 ? 1 : -1,
    sgTone: changeTone(r.sg, false) === 'is-gain' ? 'is-gain' : '',
    asTotal: r.greensStrip == null && r.greens == null,
    posted: r.posted == null ? '—' : String(r.posted),
  };
}

/** The rounds workspace's head line (RD-003 copy): "14 rounds posted by the team. Newest first." */
export function roundsHead(total: number, coach: boolean): string {
  return coach ? `${plural(total, 'round')} posted by the team. Newest first.` : `${plural(total, 'round')} this fall. Newest first.`;
}

/** "11 more in Team rounds" under the workspace's twenty (a player's page is "Rounds"). Null when everything shows. */
export function roundsMore(total: number, shown: number, coach = true): string | null {
  return total > shown ? `${total - shown} more in ${coach ? 'Team rounds' : 'Rounds'}` : null;
}

/** The strokes-gained bar from its centre axis, as a signed share of the bar's half (a swing of 4 fills it). */
export function sgShare(sg: number | null): number {
  if (sg == null) return 0;
  return Math.max(-1, Math.min(1, sg / 4));
}

/** A tile's title for the announcements tile: the urgency word in place of the title when the newest is high or urgent. */
export function noticeTitle(a: ChHubAnnouncement | null): string {
  if (a?.urgency === 'urgent') return 'Urgent';
  if (a?.urgency === 'high') return 'High priority';
  return 'Announcements';
}

/** "5 of 6 acknowledged". */
export function ackLine(a: Pick<ChHubAnnouncement, 'ackCount' | 'recipients'>, mineAcked = false): string {
  return `${a.ackCount + (mineAcked ? 1 : 0)} of ${a.recipients} acknowledged`;
}

/** The newest file's badge (PDF, DOC, XLS, IMG) from its type, else the type's own short word. */
export function fileBadge(f: Pick<ChHubFile, 'type' | 'title'>): string {
  const t = `${f.type} ${f.title}`.toLowerCase();
  if (/pdf/.test(t)) return 'PDF';
  if (/\b(docx?|word)\b|\.docx?$/.test(t)) return 'DOC';
  if (/\b(xlsx?|csv|sheet)\b|\.xlsx?$|\.csv$/.test(t)) return 'XLS';
  if (/image|png|jpe?g|heic|webp|gif/.test(t)) return 'IMG';
  const word = f.type.replace(/^.*\//, '').replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase();
  return word || 'FILE';
}

/** Every file across the folders, newest first (a file with no date goes last, keeping its folder's order). */
export function filesNewestFirst(folders: ChTeamHub['documents']['folders']): ChHubFile[] {
  const all = folders.flatMap((f) => f.files);
  return all
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (b.f.at ?? b.f.date ?? '').localeCompare(a.f.at ?? a.f.date ?? '') || a.i - b.i)
    .map((x) => x.f);
}

export function filesWord(n: number): string {
  return plural(n, 'file');
}

/** The tasks tile's header word: "1 late" for a coach, "3 open" for a player; null when there is nothing to say. */
export function tasksAside(opts: { coach: boolean; late: number; open: number }): { word: string; late: boolean } | null {
  if (opts.coach) return opts.late > 0 ? { word: `${opts.late} late`, late: true } : null;
  return opts.open > 0 ? { word: `${opts.open} open`, late: false } : null;
}

/** "4/6" done of assigned. */
export function meterWord(t: Pick<ChHubTask, 'done'>): string | null {
  return t.done ? `${t.done[0]}/${t.done[1]}` : null;
}

/** The meter's fill, 0 to 1. */
export function meterShare(t: Pick<ChHubTask, 'done'>): number {
  return t.done && t.done[1] > 0 ? Math.min(1, t.done[0] / t.done[1]) : 0;
}

/** The day strip's marks: a dot for a day with events, a flag for a day with a trip. */
export interface StripDay {
  date: string;
  letter: string;
  day: number;
  today: boolean;
  dot: boolean;
  flag: boolean;
}

export function weekStrip(days: ChHubDay[]): StripDay[] {
  return days.slice(0, 7).map((d, i) => ({ date: d.date, letter: d.weekday.slice(0, 1), day: d.day, today: i === 0, dot: d.events.length > 0, flag: !!d.trip || d.events.some((e) => /qualif/i.test(e.kind)) }));
}

/** The next event across the week, or the one on now: its time, title and place (null when nothing is left). One that has finished is passed over (HUB-C19). */
export function nextEvent(days: ChHubDay[]): { id: string; time: string; title: string; place: string | null; day: ChHubDay; now: boolean } | null {
  for (const d of days) {
    const e = d.events.find((x) => x.phase !== 'over');
    if (e) return { id: e.id, time: e.time, title: e.title, place: e.place, day: d, now: e.phase === 'now' };
  }
  return null;
}

/** "Today · Green 2": the day's word and the place; "Now" for an event that has started. */
export function nextEventWhere(day: ChHubDay, today: ChHubDay | undefined, place: string | null, now = false): string {
  const word = now ? 'Now' : today && day.date === today.date ? 'Today' : day.weekday;
  return [word, place].filter(Boolean).join(' · ');
}

/** Trips the pass shows: the upcoming ones, soonest first as the hub already orders them. */
export function passTrips(trips: ChHubTrip[]): ChHubTrip[] {
  return trips.filter((t) => t.upcoming);
}

/** The slip's colour class for a strokes-gained figure's minus: a true minus is printed by `formatSigned`. */
export const SG_MINUS = MINUS;

/** "Due Tomorrow", "Was due Oct 10": a task's second line. Null with no date. */
export function taskSub(t: Pick<ChHubTask, 'due' | 'status'>): string | null {
  if (!t.due) return null;
  return t.status === 'overdue' ? `Was due ${t.due}` : `Due ${t.due}`;
}

/** "3:30 PM" as the big figure and its small suffix; a time with no suffix keeps all of it as the figure. */
export function splitTime(time: string): { figure: string; suffix: string | null } {
  const m = /^(.*?)\s*([AP]M)$/i.exec(time.trim());
  return m ? { figure: m[1]!, suffix: m[2]!.toUpperCase() } : { figure: time, suffix: null };
}
