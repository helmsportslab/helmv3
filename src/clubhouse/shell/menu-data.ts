import type { ChShellData } from '../data/shell';
import type { ChNavItem, ChRole } from './nav';
import { badgeCount } from './badge-count';

/**
 * The phone section menu's content rules (docs/clubhouse/section-menu/SPEC.md 2 to 4) as pure functions, so every line of
 * copy and every fallback is tested in one place and SectionMenu.tsx only draws. Inputs are what the shell already has
 * (ChShellData, the polled badge counts, the role's sections from nav.ts) plus `extra`: the reads the shell does not
 * make yet (the next event, averages, the newest CoachHelm insight; PLACEMENT.md build order step 4).
 *
 * In `extra`, `undefined` means "not read" (not fetched yet, or the read failed) and `null` means "read, and there is
 * none". The two say different things (SPEC 3.1: an empty week is not a calendar that couldn't load).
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
}

export interface MenuWait {
  count: number;
  text: string;
  href: string;
}

export interface MenuExtra {
  nextEvent?: MenuNextEvent | null;
  /** Team (coach) or own (player) scoring average over the last 30 days, and its change to par. */
  average?: { value: number; toPar: number } | null;
  unreadInsights?: { count: number; newestTitle: string } | null;
  hubNewestAuthor?: string | null;
  rosterSize?: number | null;
  /** Up next's chips: coach join requests and players who have not answered; player invites and acknowledgements. */
  waits?: MenuWait[];
  /** Row tails the shell does not read yet: a time ("Today", "Fri") or a dot, by section id. */
  tails?: Record<string, { kind: 'dot' } | { kind: 'when'; text: string }>;
}

export interface MenuTile {
  id: string;
  label: string;
  href: string;
  figure: string;
  unit?: string;
  line: string;
  hot: boolean;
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

/** Badge text: two digits, then 99+ (matches Bell.tsx). */
export const badgeText = (n: number): string => (n > 99 ? '99+' : String(n));

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const fmtAvg = (n: number) => n.toFixed(1);
/** To par with a true minus sign; E for even. */
export const fmtToPar = (n: number): string => (Math.abs(n) < 0.05 ? 'E' : n > 0 ? `+${n.toFixed(1)}` : `−${Math.abs(n).toFixed(1)}`);

function dayKey(at: Date, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** "Wed 14 Oct" in the team's zone. */
export function shortDate(at: Date, timeZone?: string): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${get('month')}`;
}

/** A tile's figure for when something is: a time today ("3:30", "PM"), else the weekday ("Fri"). */
export function whenFigure(iso: string, now: Date, timeZone?: string): { figure: string; unit?: string } {
  const at = new Date(iso);
  if (dayKey(at, timeZone) === dayKey(now, timeZone)) {
    const t = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(at);
    const [clock, mer] = t.split(/\s+/);
    return mer ? { figure: clock!, unit: mer } : { figure: clock! };
  }
  return { figure: new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(at) };
}

function timeRange(e: MenuNextEvent, timeZone?: string): string {
  const f = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' });
  const a = f.format(new Date(e.startsAt));
  const b = f.format(new Date(e.endsAt));
  const [ac, am] = a.split(/\s+/);
  const [, bm] = b.split(/\s+/);
  // "3:30 – 5:00 PM": one meridiem when both ends share it.
  return am && am === bm ? `${ac} – ${b}` : `${a} – ${b}`;
}

const RSVP: Record<'accepted' | 'pending' | 'declined', { text: string; attention: boolean }> = {
  accepted: { text: 'Accepted', attention: false },
  pending: { text: 'Not answered', attention: true },
  declined: { text: 'Declined', attention: false },
};

/** The Up next card (SPEC 3.1). */
export function menuUpNext(role: ChRole, extra: MenuExtra, now: Date, timeZone?: string): MenuUpNext {
  const eyebrow = `Today · ${shortDate(now, timeZone)}`;
  const calendar = '/golf/dashboard/calendar';
  const e = extra.nextEvent;
  if (e === undefined)
    return { href: calendar, eyebrow, startsAt: null, kind: 'Up next', title: "Calendar couldn't load", when: null, where: null, status: null, waits: [] };
  if (e === null)
    return {
      href: calendar,
      eyebrow,
      startsAt: null,
      kind: 'Up next',
      title: 'Nothing on the calendar this week',
      when: role === 'coach' ? 'Add an event' : null,
      where: null,
      status: null,
      waits: [],
    };
  return {
    href: e.href,
    eyebrow,
    startsAt: new Date(e.startsAt).getTime(),
    kind: `Up next · ${e.kind}`,
    title: e.title,
    when: e.teeTime ?? timeRange(e, timeZone),
    where: e.tripFirstLeg ?? e.place ?? null,
    status: role === 'player' && e.rsvp ? RSVP[e.rsvp] : null,
    waits: (extra.waits ?? []).filter((w) => w.count > 0),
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

/** The four big tiles (SPEC 3.2), in order; one whose section the role lacks (or CoachHelm switched off) is left out. */
export function menuTiles(
  role: ChRole,
  items: Readonly<Record<string, ChNavItem>>,
  shell: ChShellData,
  badges: MenuBadges,
  extra: MenuExtra,
  now: Date,
): MenuTile[] {
  const tz = shell.timezone;
  const out: MenuTile[] = [];
  for (const id of MENU_TILES[role]) {
    const item = items[id];
    if (!item) continue;
    const t = tile(id, item);
    if (!t) continue;
    out.push({ ...t, id, label: item.label, href: item.href, name: [item.label, t.unit ? `${t.figure} ${t.unit}` : t.figure, t.line].join(', ') });
  }
  return out;

  function tile(id: string, item: ChNavItem): Omit<MenuTile, 'id' | 'label' | 'href' | 'name'> | null {
    switch (id) {
      case 'coachhelm': {
        if (shell.askAvailable === false) return null;
        if (role === 'player') return { figure: 'Ask', line: 'about your rounds', hot: false };
        const u = extra.unreadInsights;
        return u && u.count > 0
          ? { figure: badgeText(u.count), unit: 'new', line: u.newestTitle, hot: true }
          : { figure: 'Ask', line: 'about your team', hot: false };
      }
      case 'calendar': {
        const e = extra.nextEvent;
        if (!e) return { figure: '—', line: 'Nothing this week', hot: false };
        const soon = new Date(e.startsAt).getTime() - now.getTime() < 24 * 3600e3;
        return { ...whenFigure(e.startsAt, now, tz), line: e.title, hot: soon && e.rsvp === 'pending' };
      }
      case 'roster': {
        const req = shell.pendingJoinRequests;
        const size = extra.rosterSize;
        return {
          figure: size == null ? '—' : String(size),
          unit: size == null ? undefined : plural(size, 'player', 'players'),
          line: req ? `${req} ${plural(req, 'request', 'requests')} to join` : "Everyone's in",
          hot: !!req,
        };
      }
      case 'stats':
      case 'rounds': {
        const r = shell.roundInProgress;
        if (role === 'player' && id === 'rounds' && r) return { figure: r.hole ? `Hole ${r.hole}` : 'Live', line: 'Resume round', hot: true };
        const a = extra.average;
        if (!a) return { figure: '—', line: 'No rounds yet', hot: false };
        return { figure: fmtAvg(a.value), line: `${role === 'coach' ? 'Team' : 'Your'} average · ${fmtToPar(a.toPar)}`, hot: false };
      }
      case 'hub': {
        const n = badgeCount(item, badges, shell) ?? 0;
        return n > 0
          ? { figure: badgeText(n), unit: plural(n, 'post', 'posts'), line: extra.hubNewestAuthor ? `From ${extra.hubNewestAuthor}` : 'New in Team Hub', hot: true }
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
  const tiles = new Set(MENU_TILES[role]);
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
  const visible = MENU_ROWS[role].map(make).filter((r): r is MenuRow => !!r);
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
