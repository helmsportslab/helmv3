import type { ChShellData } from '../data/shell';
import type { ChNavItem, ChRole } from './nav';
import type { ChClock } from '../lib/clock-cookie';
import { restyleClock } from '../lib/clock-format';
import { formatClock, formatWith, isoDay, partsWith } from '../lib/dates';
import { formatAvg, formatSigned } from '../lib/format';
import { pluralWord } from '../lib/plural';
import { badgeCount } from './badge-count';
import { EMPTY_COPY } from '../ui/empty-copy';

/**
 * The phone section menu's content rules (docs/clubhouse/section-menu/SPEC.md 2 to 4) as pure functions, so every line of
 * copy and every fallback is tested in one place and SectionMenu.tsx only draws. Inputs are what the shell already has
 * (ChShellData, the polled badge counts, the role's sections from nav.ts) plus `extra`: the menu's own reads (the next
 * event, averages, the newest CoachHelm insight; PLACEMENT.md build order step 4), made by data/section-menu-reads.ts when
 * the menu is first wanted, never with the shell.
 *
 * In `extra`, `undefined` means "not read" (the read failed) and `null` means "read, and there is none". The two say
 * different things (SPEC 3.1: an empty week is not a calendar that couldn't load). `loading` marks the moment before the
 * first answer, so a read still on its way never says it failed.
 */
export interface MenuNextEvent {
  id: string;
  href: string;
  /** Calendar's type label: Practice, Qualifier, Tournament round, Team meeting, Travel, Class. */
  kind: string;
  title: string;
  startsAt: string;
  endsAt: string;
  place?: string | null;
  /** A round's tee time, already in the team's zone ("Fri · 8:42 AM tee time"); replaces the time range. */
  teeTime?: string | null;
  /** An away event's first leg ("Bus leaves 6:15 AM"); replaces the place. */
  tripFirstLeg?: string | null;
  /** The player's own answer. */
  rsvp?: 'accepted' | 'pending' | 'declined' | null;
  /** A coach's count of who has accepted, as Home's Up next says it; absent when the event doesn't ask or the replies didn't load. */
  replies?: { going: number; invited: number };
  /**
   * An all-day event or a trip: its team-local days (YYYY-MM-DD) and Calendar's label for them ("All day", "Fri 13 – Sun 15
   * Nov"), which replaces the time range. `startsAt` is then the start of the first day and `endsAt` the end of the last, in
   * the team's zone. `leaves` is a trip's saved departure, the only clock time such an event has: the countdown's end.
   */
  days?: { first: string; last: string; label: string; leaves: string | null };
}

/** One day of Home's week, for the strip on the Up next card. */
export interface MenuDay {
  date: string;
  weekday: string;
  day: number;
  today: boolean;
  events: number;
  /** What the day is for when it is more than practice. */
  mark: 'tournament' | 'qualifier' | 'trip' | null;
  /** Today, once everything on it is over: it no longer counts as a day ahead. */
  over?: true;
  /** Drawn from the clock while the calendar is still being read: nothing is known of what is on it. */
  unread?: true;
}

/** Rounds on one day, per 18 holes: the scoring line's points, oldest first. */
export interface MenuScore {
  day: string;
  value: number;
}

export interface MenuWait {
  count: number;
  text: string;
  href: string;
}

export interface MenuExtra {
  nextEvent?: MenuNextEvent | null;
  /** Team (coach) or own (player) scoring average over the last 30 days, and its change to par (null: no round had a par). */
  /** `lastOn` (YYYY-MM-DD) and `rounds` (how many) are set when no round fell in the last 30 days and the figure is the newest rounds instead. */
  average?: { value: number; toPar: number | null; lastOn?: string | null; rounds?: number } | null;
  /** The team's (coach) or own (player) scoring on each of the newest round days behind `average`, oldest first. */
  scores?: MenuScore[];
  /** A player's newest posted round; `holes` only when it wasn't 18. Null: none posted. */
  lastRound?: { score: number; toPar: number | null; day: string; course: string | null; holes?: number } | null;
  /** Home's week, Monday first. */
  week?: MenuDay[];
  /** A few of the team, in roster order, for the Roster tile (coach). */
  rosterFaces?: Array<{ id: string; name: string }>;
  unreadInsights?: { count: number; newestTitle: string } | null;
  hubNewestAuthor?: string | null;
  rosterSize?: number | null;
  /** Up next's chips: coach join requests and players who have not answered; player invites and acknowledgements. */
  waits?: MenuWait[];
  /** Row tails the shell does not read yet: a time ("Today", "Fri") or a dot, by section id. */
  tails?: Record<string, { kind: 'dot' } | { kind: 'when'; text: string }>;
  /** The reads have not answered yet (the first open only): Up next says so instead of "couldn't load". */
  loading?: boolean;
}

export interface MenuTile {
  id: string;
  label: string;
  href: string;
  figure: string;
  unit?: string;
  line: string;
  hot: boolean;
  /** The scoring line behind the figure; only with two points or more. */
  scores?: MenuScore[];
  faces?: Array<{ id: string; name: string }>;
  /** The figure in a word or two, for the search's tile ("73.5 average"); the figure and its unit when left out. */
  brief?: string;
  /** What the figure counts, where it stands without its tile (the account card); none for a word or nothing read. */
  says?: string;
  /** The reads behind it haven't answered: the line is a shape on its way, never a claim. */
  coming?: boolean;
  /** Accessible name: label, figure and line in words. */
  name: string;
}

export type MenuTrail = { kind: 'badge'; count: number } | { kind: 'dot' } | { kind: 'when'; text: string } | null;

export interface MenuRow {
  id: string;
  label: string;
  href: string;
  trail: MenuTrail;
  name: string;
}

export interface MenuUpNext {
  /** The calendar is still being read: the card keeps a line's room for when and where. */
  coming?: boolean;
  href: string;
  /** "Today · Wed 14 Oct" */
  eyebrow: string;
  /** Epoch ms; the pill shows inside 60 minutes. Null: no pill. */
  startsAt: number | null;
  kind: string;
  title: string;
  /** The time (or tee time) and the place (or first leg); one or two, or none. */
  when: string | null;
  where: string | null;
  status: { text: string; attention: boolean } | null;
  waits: MenuWait[];
  replies: { going: number; invited: number } | null;
  week: MenuDay[];
}

export type MenuBadges = { messages: number; announcements: number; tasks: number; travel: number };

export const MENU_TILES: Record<ChRole, readonly string[]> = {
  coach: ['coachhelm', 'calendar', 'roster', 'stats'],
  player: ['coachhelm', 'calendar', 'rounds', 'hub'],
};
export const MENU_ROWS: Record<ChRole, readonly string[]> = {
  coach: ['messages', 'practice', 'hub', 'rounds'],
  player: ['messages', 'practice', 'roster', 'stats'],
};
export const MENU_MORE: Record<ChRole, readonly string[]> = {
  coach: ['qualifiers', 'tournaments', 'recruiting', 'settings'],
  player: ['qualifiers', 'tournaments', 'classes', 'settings'],
};

/**
 * A player who can't ask CoachHelm has no live line for its tile, so the next row with a figure, My stats, takes its place
 * and CoachHelm leads the rows (SPEC 3.2): its section is still there, and the menu is the phone's only way to it. A
 * coach's tile counts unread insights with or without Ask, so it stays.
 */
const askOff = (role: ChRole, shell: Pick<ChShellData, 'askAvailable'>) => role === 'player' && shell.askAvailable === false;
const tileIds = (role: ChRole, shell: ChShellData): readonly string[] =>
  askOff(role, shell) ? [...MENU_TILES[role].filter((id) => id !== 'coachhelm'), 'stats'] : MENU_TILES[role];
const rowIds = (role: ChRole, shell: ChShellData): readonly string[] =>
  askOff(role, shell) ? ['coachhelm', ...MENU_ROWS[role].filter((id) => id !== 'stats')] : MENU_ROWS[role];

/** Badge text: two digits, then 99+ (matches Bell.tsx). */
export const badgeText = (n: number): string => (n > 99 ? '99+' : String(n));

const fmtAvg = (n: number) => formatAvg(n);
/** To par with a true minus sign; E for even. */
export const fmtToPar = (n: number): string => (Math.abs(n) < 0.05 ? 'E' : formatSigned(n, 1));

const dayKey = (at: Date, timeZone: string | undefined): string => isoDay(at, timeZone);

/** "Wed, Oct 14" in the team's zone. */
/** "Oct 5" from a YYYY-MM-DD day (a calendar day: read at noon UTC so no zone moves it). */
export function dayMonth(day: string): string {
  const p = partsWith(new Date(`${day}T12:00:00Z`), { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('month')} ${get('day')}`;
}

export function shortDate(at: Date, timeZone?: string): string {
  const p = partsWith(at, { timeZone, weekday: 'short', day: 'numeric', month: 'short' });
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('weekday')}, ${get('month')} ${get('day')}`;
}

/** A tile's figure for when something is: a time today ("3:30", "PM"; "15:30" on a 24-hour clock), else the weekday ("Fri"). */
export function whenFigure(iso: string, now: Date, timeZone?: string, clock?: ChClock): { figure: string; unit?: string } {
  const at = new Date(iso);
  if (dayKey(at, timeZone) === dayKey(now, timeZone)) {
    const [time, mer] = formatClock(at, timeZone, clock).split(/\s+/);
    return mer ? { figure: time!, unit: mer } : { figure: time! };
  }
  return { figure: formatWith(at, { timeZone, weekday: 'short' }) };
}

/**
 * The Calendar tile's figure for the next event: an all-day event or a trip says `Today` once its first day has come (a trip
 * with a departure still ahead says that time instead), else its first day's weekday; a timed event goes by its start.
 * Without `now` (the page is hydrating) it is always the weekday, which the server and the browser agree on.
 */
function nextWhenFigure(e: MenuNextEvent, now: Date | null, timeZone?: string, clock?: ChClock): { figure: string; unit?: string } {
  if (!now) return { figure: formatWith(new Date(e.startsAt), { timeZone, weekday: 'short' }) };
  const d = e.days;
  if (!d) return whenFigure(e.startsAt, now, timeZone, clock);
  if (d.leaves && Date.parse(d.leaves) > now.getTime()) return whenFigure(d.leaves, now, timeZone, clock);
  return d.first <= dayKey(now, timeZone) ? { figure: 'Today' } : whenFigure(e.startsAt, now, timeZone, clock);
}

/** When the countdown runs to: a timed event's start, a trip's departure; null for an all-day event, which has no clock time. */
function countdownFrom(e: MenuNextEvent): number | null {
  if (!e.days) return new Date(e.startsAt).getTime();
  return e.days.leaves ? Date.parse(e.days.leaves) : null;
}

function timeRange(e: MenuNextEvent, timeZone?: string, clock?: ChClock): string {
  const a = formatClock(e.startsAt, timeZone, clock);
  const b = formatClock(e.endsAt, timeZone, clock);
  const [ac, am] = a.split(/\s+/);
  const [, bm] = b.split(/\s+/);
  // "3:30 – 5:00 PM": one meridiem when both ends share it; a 24-hour clock has none.
  return am && am === bm ? `${ac} – ${b}` : `${a} – ${b}`;
}

/**
 * "Fri · 1:08 – 3:08 PM": the card's top line is today's date, so a time (or "All day") alone read as today's. The short
 * weekday, as the Calendar tile has it, keeps the line whole at 320. A week or more ahead it is the date ("Mon, Oct 19"),
 * as the weekday alone could be today's. A label that is a date already (a trip's) names its own day.
 */
function onItsDay(when: string, e: MenuNextEvent, now: Date | null, timeZone?: string): string {
  // While the page hydrates the day is not known yet, so the time waits with the date line above it.
  if (!now) return when;
  const today = dayKey(now, timeZone);
  const first = e.days?.first ?? dayKey(new Date(e.startsAt), timeZone);
  if (first <= today || (e.days && /\d/.test(e.days.label))) return when;
  const noon = new Date(`${first}T12:00:00Z`);
  const weekAhead = noon.getTime() - Date.parse(`${today}T12:00:00Z`) >= 7 * 24 * 3600e3;
  return `${weekAhead ? shortDate(noon, 'UTC') : formatWith(noon, { timeZone: 'UTC', weekday: 'short' })} · ${when}`;
}

const RSVP: Record<'accepted' | 'pending' | 'declined', { text: string; attention: boolean }> = {
  accepted: { text: 'Accepted', attention: false },
  pending: { text: 'Not answered', attention: true },
  declined: { text: 'Declined', attention: false },
};

/**
 * A new read over the last one (SPEC 3.1 "keep the last shown event if it has not ended"; SPEC 4 "a failed read keeps the
 * last value"): each field the new read failed (`undefined`) keeps its last good value; the next event only while it has
 * not ended. `loading` never carries over: once anything answered, the menu has read.
 */
export function holdLastGood(prev: MenuExtra | undefined, next: MenuExtra, now: number): MenuExtra {
  const out: MenuExtra = { ...next };
  delete out.loading;
  if (!prev) return out;
  const keys = ['average', 'scores', 'lastRound', 'week', 'rosterFaces', 'unreadInsights', 'hubNewestAuthor', 'rosterSize', 'waits', 'tails'] as const;
  for (const k of keys) if (out[k] === undefined && prev[k] !== undefined) (out as Record<string, unknown>)[k] = prev[k];
  if (out.nextEvent === undefined && prev.nextEvent && Date.parse(prev.nextEvent.endsAt) > now) out.nextEvent = prev.nextEvent;
  return out;
}

/** True when Up next holds an event, not one of its three lines about the calendar (`kind` is then "Up next" alone). */
export function isRealUpNext(next: MenuUpNext): boolean {
  return next.kind !== 'Up next';
}

/** This week's days from the clock alone, so the strip has its place before the calendar answers. */
export function bareWeek(now: Date, timeZone?: string): MenuDay[] {
  const today = dayKey(now, timeZone);
  const noon = Date.parse(`${today}T12:00:00Z`);
  const monday = noon - ((new Date(noon).getUTCDay() + 6) % 7) * 86_400_000;
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((weekday, i) => {
    const d = new Date(monday + i * 86_400_000);
    const date = d.toISOString().slice(0, 10);
    return { date, weekday, day: d.getUTCDate(), today: date === today, events: 0, mark: null, unread: true as const };
  });
}

/** The Up next card (SPEC 3.1). `now` is null while the page hydrates: the server may have drawn it on another day, so the date waits for the browser. The server writes its labels (a tee time, a trip's first leg) in 12 hours; they are rewritten for the person's clock. */
export function menuUpNext(role: ChRole, extra: MenuExtra, now: Date | null, timeZone?: string, clock: ChClock = '12'): MenuUpNext {
  const eyebrow = now ? `Today · ${shortDate(now, timeZone)}` : 'Today';
  const calendar = '/golf/dashboard/calendar';
  const e = extra.nextEvent;
  const week = extra.week ?? [];
  if (e === undefined && extra.loading)
    return { href: calendar, eyebrow, startsAt: null, kind: 'Up next', title: 'Checking the calendar', when: null, where: null, status: null, waits: [], replies: null, coming: true, week: now ? bareWeek(now, timeZone) : week };
  if (e === undefined)
    return { href: calendar, eyebrow, startsAt: null, kind: 'Up next', title: 'Calendar couldn’t load', when: null, where: null, status: null, waits: [], replies: null, week };
  if (e === null)
    return {
      href: calendar,
      eyebrow,
      startsAt: null,
      kind: 'Up next',
      title: EMPTY_COPY.noEvents('this week'),
      when: role === 'coach' ? 'Add an event' : null,
      where: null,
      status: null,
      waits: [],
      replies: null,
      week,
    };
  const label = (text: string | null | undefined) => (text ? restyleClock(text, clock) : null);
  return {
    href: e.href,
    eyebrow,
    startsAt: countdownFrom(e),
    kind: `Up next · ${e.kind}`,
    title: e.title,
    when: label(e.teeTime) ?? onItsDay(label(e.days?.label) ?? timeRange(e, timeZone, clock), e, now, timeZone),
    where: label(e.tripFirstLeg) ?? e.place ?? null,
    status: role === 'player' && e.rsvp ? RSVP[e.rsvp] : null,
    waits: (extra.waits ?? []).filter((w) => w.count > 0),
    replies: role === 'coach' && e.replies && e.replies.invited > 0 ? e.replies : null,
    week,
  };
}

/** "in 4:59" under 10 minutes, "in 42 min" under an hour, "Now" once started (until it ends); null otherwise. */
export function countdownText(startsAt: number | null, now: number): string | null {
  if (startsAt == null) return null;
  const ms = startsAt - now;
  if (ms > 3600e3) return null;
  if (ms <= 0) return 'Now';
  if (ms < 600e3) {
    const s = Math.floor(ms / 1000);
    return `in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  return `in ${Math.ceil(ms / 60e3)} min`;
}

/** The four big tiles (SPEC 3.2), in order; one whose section the role lacks is left out. */
export function menuTiles(
  role: ChRole,
  items: Readonly<Record<string, ChNavItem>>,
  shell: ChShellData,
  badges: MenuBadges,
  extra: MenuExtra,
  now: Date | null,
  clock?: ChClock,
): MenuTile[] {
  const tz = shell.timezone;
  const out: MenuTile[] = [];
  for (const id of tileIds(role, shell)) {
    const item = items[id];
    if (!item) continue;
    const t = tile(id, item);
    if (!t) continue;
    // The first open's reads haven't answered: what a tile can't say yet it doesn't claim ("No rounds yet").
    const coming = !!extra.loading && t.figure === '—';
    const shown = coming ? { ...t, line: '', hot: false, coming } : t;
    out.push({ ...shown, id, label: item.label, href: item.href, name: coming ? `${item.label}, loading` : [item.label, t.unit ? `${t.figure} ${t.unit}` : t.figure, t.line].join(', ') });
  }
  return out;

  function tile(id: string, item: ChNavItem): Omit<MenuTile, 'id' | 'label' | 'href' | 'name'> | null {
    switch (id) {
      case 'coachhelm': {
        if (role === 'player') return { figure: 'Ask', line: 'about your rounds', hot: false };
        const u = extra.unreadInsights;
        if (u && u.count > 0) return { figure: badgeText(u.count), unit: 'new', line: u.newestTitle, hot: true };
        if (shell.askAvailable !== false) return { figure: 'Ask', line: 'about your team', hot: false };
        // `null` is a read with nothing new in it; `undefined` is a read that hasn't answered or failed.
        return u === undefined ? { figure: '—', line: 'Reads on your team', hot: false } : { figure: '0', unit: 'new', line: 'All caught up', hot: false };
      }
      case 'calendar': {
        const e = extra.nextEvent;
        if (!e) return { figure: '—', line: 'Nothing this week', hot: false };
        // With the week read, the tile counts the days still to come with something on: an event of three days is three of them,
        // and a day whose events are over is none. The card above says what is next, so the line says what follows it.
        const today = now ? dayKey(now, tz) : '';
        const ahead = now ? (extra.week ?? []).filter((d) => d.date >= today && d.events > 0 && !d.over) : [];
        const left = ahead.length;
        const first = e.days?.first ?? dayKey(new Date(e.startsAt), tz);
        const after = ahead.filter((d) => d.date > first);
        const big = after.find((d) => d.mark === 'tournament' || d.mark === 'qualifier');
        const then = after[0];
        const last = ahead[left - 1];
        const soon = !!now && new Date(e.startsAt).getTime() - now.getTime() < 24 * 3600e3;
        if (last)
          return {
            figure: String(left),
            unit: `event ${pluralWord(left, 'day')}`,
            line: big ? `${big.mark === 'tournament' ? 'Tournament' : 'Qualifier'} ${big.weekday}` : then ? `Then ${then.weekday}` : `Nothing after ${last.today ? 'today' : last.weekday}`,
            hot: soon && e.rsvp === 'pending',
            says: `event ${pluralWord(left, 'day')} left`,
          };
        return { ...nextWhenFigure(e, now, tz, clock), line: e.title, hot: soon && e.rsvp === 'pending' };
      }
      case 'roster': {
        const req = shell.pendingJoinRequests;
        const size = extra.rosterSize;
        return {
          figure: size == null ? '—' : String(size),
          unit: size == null ? undefined : pluralWord(size, 'player'),
          line: req ? `${req} ${pluralWord(req, 'request')} to join` : 'Everyone’s in',
          hot: !!req,
          ...(size == null ? {} : { says: pluralWord(size, 'player') }),
          ...(!req && extra.rosterFaces?.length ? { faces: extra.rosterFaces.slice(0, 2) } : {}),
        };
      }
      case 'stats':
      case 'rounds': {
        const r = shell.roundInProgress;
        if (role === 'player' && id === 'rounds' && r) return { figure: r.hole ? `Hole ${r.hole}` : 'Live', line: 'Resume round', hot: true };
        const a = extra.average;
        // Beside each other (askOff), Rounds is the last one played and My stats is the average: one figure is never told twice.
        const last = extra.lastRound;
        if (role === 'player' && id === 'rounds' && last && tileIds(role, shell).includes('stats'))
          return { figure: String(last.score), unit: last.toPar === null ? undefined : last.toPar === 0 ? 'E' : formatSigned(last.toPar, 0), line: `${dayMonth(last.day)}${last.holes ? ` · ${last.holes} holes` : last.course ? ` · ${last.course}` : ''}`, hot: false, brief: `Last ${last.score}`, says: last.holes ? `last round, ${last.holes} holes` : 'last round' };
        // My stats stands beside Rounds here (askOff), which already says the average: it says what the scores are against par.
        if (role === 'player' && id === 'stats' && !a) return { figure: '—', line: 'Your trends', hot: false };
        if (role === 'player' && id === 'stats' && !last && a?.toPar != null) return { figure: fmtToPar(a.toPar), line: 'To par on average', hot: false };
        if (!a) return { figure: '—', line: last ? 'No counted rounds yet' : 'No rounds yet', hot: false };
        // The card and the team list stand over Home, whose own average is the last ten rounds: theirs says it is thirty days.
        const line = { says: !a.lastOn ? '30-day average' : role === 'coach' ? 'team average' : 'average', brief: a.lastOn ? `${fmtAvg(a.value)} average` : `30-day avg ${fmtAvg(a.value)}`, ...(extra.scores && extra.scores.length > 1 ? { scores: extra.scores } : {}) };
        const who = `${role === 'coach' ? 'Team' : 'Your'} average`;
        // Rounds older than the 30-day window: say which rounds and up to when, so the average never reads as the last round's score.
        if (a.lastOn) return { figure: fmtAvg(a.value), line: `${a.rounds && a.rounds > 1 ? `Last ${a.rounds} rounds, to` : 'Last round'} ${dayMonth(a.lastOn)}`, hot: false, ...line };
        return { figure: fmtAvg(a.value), line: a.toPar == null ? who : `${who} · ${fmtToPar(a.toPar)}`, hot: false, ...line };
      }
      case 'hub': {
        const n = badgeCount(item, badges, shell) ?? 0;
        return n > 0
          ? { figure: badgeText(n), unit: pluralWord(n, 'post'), line: extra.hubNewestAuthor ? `From ${extra.hubNewestAuthor}` : 'New in Team Hub', hot: true, says: 'to read' }
          : { figure: '0', line: 'All caught up', hot: false };
      }
      default:
        return null;
    }
  }
}

/**
 * The list (SPEC 3.3): the always-visible rows, then any row behind More with something waiting (a waiting row is never
 * folded, SPEC 2), then what More folds away. A badge comes from badge-count.ts exactly as the sidebar and strip read it.
 */
export function menuRows(
  role: ChRole,
  items: Readonly<Record<string, ChNavItem>>,
  shell: ChShellData,
  badges: MenuBadges,
  extra: MenuExtra,
): { visible: MenuRow[]; folded: MenuRow[] } {
  const tiles = new Set(tileIds(role, shell));
  const trailOf = (it: ChNavItem): MenuTrail => {
    const n = badgeCount(it, badges, shell);
    if (n) return { kind: 'badge', count: n };
    return extra.tails?.[it.id] ?? null;
  };
  const make = (id: string): MenuRow | null => {
    const it = items[id];
    if (!it || tiles.has(id)) return null;
    const trail = trailOf(it);
    const say = !trail ? '' : trail.kind === 'badge' ? `, ${trail.count} new` : trail.kind === 'dot' ? ', new' : `, ${trail.text}`;
    return { id, label: it.label, href: it.href, trail, name: it.label + say };
  };
  const visible = rowIds(role, shell).map(make).filter((r): r is MenuRow => !!r);
  const folded: MenuRow[] = [];
  for (const r of MENU_MORE[role].map(make)) {
    if (!r) continue;
    (r.trail ? visible : folded).push(r);
  }
  return { visible, folded };
}

/** The menu button's dot: anything inside carries a badge, a dot or a hot line (SPEC 4). */
export function menuWaiting(tiles: readonly MenuTile[], rows: { visible: readonly MenuRow[]; folded: readonly MenuRow[] }): boolean {
  return tiles.some((t) => t.hot) || [...rows.visible, ...rows.folded].some((r) => r.trail?.kind === 'badge' || r.trail?.kind === 'dot');
}

/** The role's sections by id, as the menu looks them up. */
export function menuItems(sections: readonly ChNavItem[]): Record<string, ChNavItem> {
  return Object.fromEntries(sections.map((s) => [s.id, s]));
}
