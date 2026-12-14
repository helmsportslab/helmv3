/**
 * The section menu's content rules (SPEC.md sections 2 to 4) as one pure function, so the copy and the fallbacks are
 * tested in one place and the components only draw. Inputs are the reads the shell already has: ChShellData
 * (data/shell.ts), the polled badge counts (NotificationBadgeProvider) and the nav items (shell/nav.ts). The two reads
 * the shell does not have yet (next event, team / player averages, newest CoachHelm insight) come in as `extra`;
 * PLACEMENT.md says where each would come from.
 * Proposal: not compiled. When moved under src/clubhouse/shell/, fix the import paths.
 */
import type { ChShellData } from '../data/shell';
import type { ChNavItem } from './nav';
import { badgeCount } from './badge-count';

export type ChRole = 'coach' | 'player';

export interface MenuExtra {
  /** The next calendar event the viewer is expected at, within 7 days. undefined = not read yet / failed. */
  nextEvent?: {
    id: string;
    kind: string; // Calendar's type label: Practice, Qualifier, ...
    title: string;
    startsAt: string; // ISO
    endsAt: string;
    place?: string | null;
    teeTime?: string | null; // for rounds, already formatted in the team's zone
    tripFirstLeg?: string | null; // e.g. "Bus leaves 6:15 AM"
    rsvp?: 'accepted' | 'pending' | 'declined' | null; // the player's own
    notAnswered?: number; // coach: players who have not answered
  } | null;
  /** Team (coach) or own (player) scoring average over the last 30 days, and its change to par. */
  average?: { value: number; toPar: number } | null;
  unreadInsights?: { count: number; newestTitle: string } | null;
  hubNewestAuthor?: string | null;
  invitesToAccept?: number;
  toAcknowledge?: number;
  rosterSize?: number | null;
}

export interface MenuTile {
  id: string;
  label: string;
  figure: string;
  unit?: string;
  line: string;
  hot: boolean;
  /** Accessible name: label, figure and line in words. */
  name: string;
  href: string;
}

export interface MenuRow {
  id: string;
  label: string;
  href: string;
  trail: { kind: 'badge'; count: number } | { kind: 'dot' } | { kind: 'when'; text: string } | null;
  name: string;
}

export const MENU_TILES: Record<ChRole, string[]> = {
  coach: ['coachhelm', 'calendar', 'roster', 'stats'],
  player: ['coachhelm', 'calendar', 'rounds', 'hub'],
};
export const MENU_ROWS: Record<ChRole, string[]> = {
  coach: ['messages', 'practice', 'hub', 'rounds'],
  player: ['messages', 'practice', 'roster', 'stats'],
};
export const MENU_MORE: Record<ChRole, string[]> = {
  coach: ['qualifiers', 'tournaments', 'recruiting', 'settings'],
  player: ['qualifiers', 'tournaments', 'classes', 'settings'],
};

/** Badge text: two digits, then 99+ (matches Bell.tsx). */
export const badgeText = (n: number): string => (n > 99 ? '99+' : String(n));

const fmtAvg = (n: number) => n.toFixed(1);
const fmtToPar = (n: number) => (n === 0 ? 'E' : n > 0 ? `+${n.toFixed(1)}` : `−${Math.abs(n).toFixed(1)}`);
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function menuTiles(
  role: ChRole,
  items: Record<string, ChNavItem>,
  shell: ChShellData,
  badges: { messages: number; announcements: number; tasks: number; travel: number },
  extra: MenuExtra,
  dayLabel: (iso: string) => string, // "Fri" or "3:30 PM" today, in shell.timezone
): MenuTile[] {
  const out: MenuTile[] = [];
  for (const id of MENU_TILES[role]) {
    const item = items[id];
    if (!item) continue;
    const t = tile(id);
    if (t) out.push({ ...t, id, label: item.label, href: item.href, name: `${item.label}, ${t.figure}${t.unit ? ' ' + t.unit : ''}, ${t.line}` });
  }
  return out;

  function tile(id: string): Omit<MenuTile, 'id' | 'label' | 'href' | 'name'> | null {
    switch (id) {
      case 'coachhelm': {
        if (role === 'player') return shell.askAvailable === false ? null : { figure: 'Ask', line: 'about your rounds', hot: false };
        const u = extra.unreadInsights;
        return u && u.count > 0
          ? { figure: `${badgeText(u.count)} new`, line: u.newestTitle, hot: true }
          : { figure: 'Ask', line: 'about your team', hot: false };
      }
      case 'calendar': {
        const e = extra.nextEvent;
        if (!e) return { figure: '—', line: 'Nothing this week', hot: false };
        const soon = new Date(e.startsAt).getTime() - Date.now() < 24 * 3600e3;
        return { figure: dayLabel(e.startsAt), line: e.title, hot: soon && e.rsvp === 'pending' };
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
        const n = badgeCount(items.hub, badges, shell) ?? 0;
        return n > 0
          ? { figure: badgeText(n), unit: plural(n, 'post', 'posts'), line: extra.hubNewestAuthor ? `From ${extra.hubNewestAuthor}` : 'New in Team Hub', hot: true }
          : { figure: '0', line: 'All caught up', hot: false };
      }
      default:
        return null;
    }
  }
}

/** Rows, with anything waiting lifted out of More (SPEC 2: a waiting row is never folded). */
export function menuRows(
  role: ChRole,
  items: Record<string, ChNavItem>,
  trailOf: (id: string) => MenuRow['trail'],
): { visible: MenuRow[]; folded: MenuRow[] } {
  const make = (id: string): MenuRow | null => {
    const it = items[id];
    if (!it) return null;
    const trail = trailOf(id);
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
