import { SECTIONS as SETTINGS_SECTIONS } from '../screens/settings/model';
import {
  ChartColumn,
  BrainCircuit,
  CalendarDays,
  ClipboardList,
  Flag,
  GraduationCap,
  House,
  Medal,
  MessageSquare,
  Settings,
  Target,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';

/** Sidebar sections, in order (v2 gh-nav.js). */
export type ChNavSection = 'Team' | 'My game' | 'School';
export const CH_NAV_SECTIONS: readonly (ChNavSection | undefined)[] = [undefined, 'Team', 'My game', 'School'];

/**
 * One glyph per section (#2905, UI Constitution Art. VI "One icon family"): the nav item and every page, sheet,
 * palette command and card about that section draw the same glyph, and no glyph stands for two sections. Tournaments
 * are the trophy (what a team wins at an event); Qualifiers the medal (a ranking among teammates); a practice plan
 * the target. Screens import from here rather than naming the lucide glyph per file.
 */
export const CH_SECTION_ICON = {
  hub: ClipboardList,
  roster: Users,
  stats: ChartColumn,
  rounds: Flag,
  qualifiers: Medal,
  tournaments: Trophy,
  practice: Target,
} as const satisfies Record<string, LucideIcon>;

export interface ChNavItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  section?: ChNavSection;
  /** `hub`: a player's unread announcements, tasks and trips, as the current app's Team Hub badge counts them; a coach's overdue tasks. */
  badge?: 'messages' | 'joinRequests' | 'hub';
}

/**
 * Coach navigation, in the v2 design's order (D-66, design/handoff/gh-nav.js).
 * Every entry is a designed screen; one not rebuilt yet (CoachHelm, Team Hub)
 * opens the not-rebuilt notice. Practice, Lineups, Events and Scouting are not
 * in v2's sidebar and are left out. Rounds (the team's posted rounds) was added after v2: the coach reached them only
 * through Stats before.
 */
export const CH_NAV_COACH: readonly ChNavItem[] = [
  { id: 'home', label: 'Home', href: '/golf/dashboard', icon: House },
  { id: 'coachhelm', label: 'CoachHelm', href: '/golf/dashboard/coachhelm', icon: BrainCircuit },
  { id: 'calendar', label: 'Calendar', href: '/golf/dashboard/calendar', icon: CalendarDays },
  { id: 'messages', label: 'Messages', href: '/golf/dashboard/messages', icon: MessageSquare, badge: 'messages' },
  // Team Hub sits under Team, with the roster (owner, 2026-10-16).
  { id: 'hub', label: 'Team Hub', href: '/golf/dashboard/team-hub', icon: CH_SECTION_ICON.hub, badge: 'hub', section: 'Team' },
  { id: 'roster', label: 'Roster', href: '/golf/dashboard/roster', icon: CH_SECTION_ICON.roster, section: 'Team', badge: 'joinRequests' },
  { id: 'stats', label: 'Stats', href: '/golf/dashboard/stats', icon: CH_SECTION_ICON.stats, section: 'Team' },
  { id: 'rounds', label: 'Rounds', href: '/golf/dashboard/rounds', icon: CH_SECTION_ICON.rounds, section: 'Team' },
  { id: 'qualifiers', label: 'Qualifiers', href: '/golf/dashboard/qualifiers', icon: CH_SECTION_ICON.qualifiers, section: 'Team' },
  { id: 'recruiting', label: 'Recruiting', href: '/golf/dashboard/recruiting', icon: GraduationCap, section: 'Team' },
];

/**
 * Player navigation (D-66): v2's Home, CoachHelm, Team Hub, Rounds (My game)
 * and Classes (School), plus the player screens already built that v2 hasn't
 * designed yet (Calendar, Messages, My stats, Qualifiers), kept until it does.
 * The Roster is the owner's addition (2026-10-01, Q-130): the coach's screen,
 * read-only. The boards' player nav has no Roster; it is a sidebar entry under
 * Team, and so a row in the phone More sheet.
 */
export const CH_NAV_PLAYER: readonly ChNavItem[] = [
  { id: 'home', label: 'Home', href: '/golf/dashboard', icon: House },
  { id: 'coachhelm', label: 'CoachHelm', href: '/golf/dashboard/coachhelm', icon: BrainCircuit },
  { id: 'calendar', label: 'Calendar', href: '/golf/dashboard/calendar', icon: CalendarDays },
  { id: 'messages', label: 'Messages', href: '/golf/dashboard/messages', icon: MessageSquare, badge: 'messages' },
  // Team Hub sits under Team, with the roster (owner, 2026-10-16).
  { id: 'hub', label: 'Team Hub', href: '/golf/dashboard/team-hub', icon: CH_SECTION_ICON.hub, badge: 'hub', section: 'Team' },
  { id: 'roster', label: 'Roster', href: '/golf/dashboard/roster', icon: CH_SECTION_ICON.roster, section: 'Team' },
  { id: 'qualifiers', label: 'Qualifiers', href: '/golf/dashboard/qualifiers', icon: CH_SECTION_ICON.qualifiers, section: 'Team' },
  { id: 'rounds', label: 'Rounds', href: '/golf/dashboard/rounds', icon: CH_SECTION_ICON.rounds, section: 'My game' },
  { id: 'stats', label: 'My stats', href: '/golf/dashboard/stats', icon: CH_SECTION_ICON.stats, section: 'My game' },
  { id: 'classes', label: 'Classes', href: '/golf/dashboard/classes', icon: GraduationCap, section: 'School' },
];

export type ChRole = 'coach' | 'player';

/** Practice (N-00, practice-plan S-PRC.home): after Calendar for coaches and players, as the design's sidebar draws it; a section on the phone's strip. */
export const CH_NAV_PRACTICE: ChNavItem = { id: 'practice', label: 'Practice', href: '/golf/dashboard/practice', icon: CH_SECTION_ICON.practice };

/** Tournaments (P016, D-80): the Team group after Qualifiers, for coaches and players; a More row on the phone. */
export const CH_NAV_TOURNAMENTS: ChNavItem = { id: 'tournaments', label: 'Tournaments', href: '/golf/dashboard/tournaments', icon: CH_SECTION_ICON.tournaments, section: 'Team' };

/**
 * Tournaments' routes (P016's nine). Both roles: a player on a coach's address (the form, the lineup) gets the page's own
 * coach-only notice, as Qualifiers does, not the not-rebuilt page.
 */
const CH_TOURNAMENTS_EXACT = '/golf/dashboard/tournaments';
const CH_TOURNAMENTS_CHILDREN = /^\/golf\/dashboard\/tournaments\/(new|compare|history|links|[0-9a-f-]{36}(\/(edit|lineup|live))?)$/i;

const insertAfter = (nav: readonly ChNavItem[], id: string, item: ChNavItem): readonly ChNavItem[] => {
  const at = nav.findIndex((i) => i.id === id);
  return at < 0 ? [...nav, item] : [...nav.slice(0, at + 1), item, ...nav.slice(at + 1)];
};

function withSections(nav: readonly ChNavItem[]): readonly ChNavItem[] {
  return insertAfter(insertAfter(nav, 'calendar', CH_NAV_PRACTICE), 'qualifiers', CH_NAV_TOURNAMENTS);
}

/**
 * The phone's first sections, in order (D-66, v2 GH.tabs; once the tab bar, now the head of the section strip, see
 * docs/clubhouse/phone/section-strip.md). Coach: Home, CoachHelm, Calendar, Stats. Player: Home, CoachHelm, Rounds,
 * Team Hub. They are fetched ahead of the first tap.
 */
export const CH_PHONE_TABS: Record<ChRole, readonly string[]> = {
  coach: ['home', 'coachhelm', 'calendar', 'stats'],
  player: ['home', 'coachhelm', 'rounds', 'hub'],
};

/** The role's phone tabs, in order, and everything else (the More sheet), in sidebar order. */
export function phoneTabsFor(role: ChRole): { tabs: ChNavItem[]; more: ChNavItem[] } {
  const nav = navFor(role);
  const ids = CH_PHONE_TABS[role];
  return {
    tabs: ids.map((id) => nav.find((i) => i.id === id)).filter((i): i is ChNavItem => !!i),
    more: nav.filter((i) => !ids.includes(i.id)),
  };
}

/** Settings, the strip's last section (the sidebar keeps it in the top bar's gear). */
export const CH_SETTINGS_ITEM: ChNavItem = { id: 'settings', label: 'Settings', href: '/golf/dashboard/settings', icon: Settings };

/**
 * The phone's section strip, in order: the first sections, then the rest in sidebar order, then Settings, each only
 * once its screen is rebuilt for the role.
 */
export function phoneSectionsFor(role: ChRole): ChNavItem[] {
  const { tabs, more } = phoneTabsFor(role);
  return [...tabs, ...more, CH_SETTINGS_ITEM].filter((i) => isRebuilt(i.href, role));
}

/** The section a phone address belongs to, Settings included; undefined for a page outside every section. */
export function phoneSectionFor(pathname: string, role: ChRole): ChNavItem | undefined {
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === CH_SETTINGS_ITEM.href || path.startsWith(`${CH_SETTINGS_ITEM.href}/`)) return CH_SETTINGS_ITEM;
  return activeNavItem(path, role);
}

export function navFor(role: ChRole): readonly ChNavItem[] {
  return withSections(role === 'player' ? CH_NAV_PLAYER : CH_NAV_COACH);
}

/**
 * Where a breadcrumb leads (S4, owner 19 Nov 2026: crumbs are links). A crumb that names one of the role's pages ("Stats"
 * over a player's stats, "CoachHelm" over a player's file) links to it; a section's name ("Team", "My game") is a group,
 * not a page, and stays text, as does a crumb for the page that is open. Practice, Tournaments and Settings are pages
 * whichever list carries them.
 */
export function crumbHref(label: string, role: ChRole, pathname: string): string | null {
  const items = [...(role === 'player' ? CH_NAV_PLAYER : CH_NAV_COACH), CH_NAV_PRACTICE, CH_NAV_TOURNAMENTS, CH_SETTINGS_ITEM];
  const item = items.find((i) => i.label === label);
  if (!item) return null;
  return pathname.replace(/\/$/, '') === item.href ? null : item.href;
}

/** @deprecated use navFor(role); kept for coach-only callers. */
export const CH_NAV = CH_NAV_COACH;

/** The item that owns a pathname: the longest matching href wins. */
/**
 * A readable name for a dashboard route with no nav item (a page not rebuilt
 * for this role), so its top bar never says "Home" (swap audit F-39):
 * /golf/dashboard/courses -> "Courses".
 */
export function routeLabel(pathname: string): string | null {
  const seg = pathname.replace(/^\/golf\/dashboard\/?/, '').split('/')[0];
  if (!seg) return null;
  // A name an apostrophe makes: the slug cannot carry it.
  if (seg === 'whats-new') return 'What’s new';
  const words = seg.split('-').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A section's page that is a root on the phone under a name of its own (Practice's Drills, Groups and Templates: each
 * page's bar is `PhoneTop start` with that name). The shell's bar says the same name while the page loads, so it does
 * not read "Practice" and then change. Null where the section's own name is the page's.
 */
const PHONE_ROOT_NAMES: Readonly<Record<string, string>> = {
  '/golf/dashboard/practice/drills': 'Drills',
  '/golf/dashboard/practice/groups': 'Groups',
  '/golf/dashboard/practice/templates': 'Templates',
};
export function phoneRootName(pathname: string): string | null {
  return PHONE_ROOT_NAMES[pathname.replace(/\/$/, '')] ?? null;
}

/**
 * The section to light for an address and its query: a page opened from a section (`from=roster`) keeps that section lit
 * (coach audit 13 Nov 2026, §8 #7: a player opened from Roster lit Stats). A `from` that names no section of the role is
 * ignored.
 */
export function activeNavItemFrom(pathname: string, search: string, role: ChRole = 'coach'): ChNavItem | undefined {
  const from = new URLSearchParams(search).get('from');
  const named = from ? navFor(role).find((i) => i.id === from) : undefined;
  return named ?? activeNavItem(pathname, role);
}

export function activeNavItem(pathname: string, role: ChRole = 'coach'): ChNavItem | undefined {
  let best: ChNavItem | undefined;
  for (const item of navFor(role)) {
    // Home owns only itself: /golf/dashboard/settings isn't "in" Home.
    const hit = pathname === item.href || (item.id !== 'home' && pathname.startsWith(item.href + '/'));
    if (hit && (!best || item.href.length > best.href.length)) best = item;
  }
  return best;
}

/**
 * Routes rebuilt in Clubhouse. Anything else renders the "not rebuilt yet"
 * placeholder inside the Clubhouse shell, never a Fairway page in a Clubhouse
 * frame. Add a route here only when its screen reaches the `desktop` gate.
 */
/** Settings and its two legacy deep links, which open a section of the one Settings page. */
const SETTINGS_ROUTES = ['/golf/dashboard/settings', '/golf/dashboard/settings/notifications', '/golf/dashboard/settings/coaching-intelligence'];

export const CH_REBUILT_ROUTES: Record<ChRole, readonly string[]> = {
  coach: [
    '/golf/dashboard',
    '/golf/dashboard/coachhelm',
    '/golf/dashboard/calendar',
    '/golf/dashboard/messages',
    '/golf/dashboard/roster',
    '/golf/dashboard/recruiting',
    '/golf/dashboard/stats',
    '/golf/dashboard/rounds',
    '/golf/dashboard/whats-new',
    '/golf/dashboard/live',
    '/golf/dashboard/qualifiers',
    '/golf/dashboard/team-hub',
    ...SETTINGS_ROUTES,
  ],
  player: ['/golf/dashboard', '/golf/dashboard/coachhelm', '/golf/dashboard/calendar', '/golf/dashboard/team-hub', '/golf/dashboard/messages', '/golf/dashboard/roster', '/golf/dashboard/rounds', '/golf/dashboard/rounds/new', '/golf/dashboard/rounds/recover', '/golf/dashboard/classes', '/golf/dashboard/stats', '/golf/dashboard/qualifiers', ...SETTINGS_ROUTES],
};

/**
 * Addresses under a rebuilt route that belong to the same screen (SCREENS.md
 * lists them with their parent). Qualifiers: /new, /[id], /[id]/edit and /[id]/selection. A
 * player on /new or /edit gets Clubhouse's coach-only state, not a Fairway page.
 */
const CH_REBUILT_CHILDREN: Record<string, RegExp> = {
  '/golf/dashboard/qualifiers': /^\/golf\/dashboard\/qualifiers\/(new|[0-9a-f-]{36}(\/(edit|selection))?)$/i,
  // Launch readiness F-03: Practice hours, the coach's team log and a player's own week.
  '/golf/dashboard/calendar': /^\/golf\/dashboard\/calendar\/hours$/,
};

const CH_PRACTICE_PAGES = /^\/golf\/dashboard\/practice(\/(format|insights|drills(\/[^/]+)?|groups|templates|print\/[^/]+|plan\/[^/]+(\/edit)?))?$/;

/**
 * Rebuilt addresses whose parent isn't rebuilt for that role. A player
 * also continues a round, /rounds/continue/[id] (P011, over the round engine;
 * /rounds/new and /rounds/recover are rebuilt routes above).
 */
const CH_REBUILT_PATTERNS: Record<ChRole, readonly RegExp[]> = {
  // P-7: a player's history at one course, reached from a round or the library (a coach's from a player's round).
  // Practice's pages decide for themselves (no feature flag): someone with no golf role goes to Calendar (practice-gate.ts),
  // a team whose practice tables are missing gets "Practice isn't on yet", and a plan that won't load shows its empty
  // state, so the segment must render.
  coach: [/^\/golf\/dashboard\/rounds\/[0-9a-f-]{36}$/i, /^\/golf\/dashboard\/rounds\/course\/[^/]+$/, CH_PRACTICE_PAGES],
  player: [/^\/golf\/dashboard\/rounds\/[0-9a-f-]{36}$/i, /^\/golf\/dashboard\/rounds\/continue\/[0-9a-f-]{36}$/i, /^\/golf\/dashboard\/rounds\/course\/[^/]+$/, CH_PRACTICE_PAGES],
};

/**
 * Old addresses whose screen Clubhouse moved: their route redirects from its layout or page (routes/alias.ts). Under
 * the dashboard's loading boundary that redirect arrives in the stream and fires only when the segment renders, so the
 * frame renders it (hidden) behind the not-rebuilt page instead of dropping it. A guard test keeps this list in step
 * with every route that calls redirectToClubhouse.
 */
export const CH_ALIASED_ROUTES: Readonly<Record<ChRole, readonly RegExp[]>> = (() => {
  const both: ChRole[] = ['coach', 'player'];
  // Each row with the roles its layout sends on (its `redirectToClubhouse({ coach, player })` keys; a guard test reads
  // them). A role with no target is not waiting on a redirect: it sees its own page at once (F-0055).
  const rows: Array<[RegExp, ChRole[]]> = [
    [/^\/golf\/dashboard\/team$/, both],
    [/^\/golf\/dashboard\/intelligence$/, both],
    // Courses has no Clubhouse page for either role: both open Home (GAP-R-12).
    [/^\/golf\/dashboard\/courses$/, both],
    [/^\/golf\/dashboard\/roster\/[^/]+$/, both],
    // A player's old pages and everything under them: next.config sends /players/<id> on to /players/<id>/game, and an old
    // genome link to /players/<id>/genome, before any layout runs (A30), so those are the addresses that arrive here.
    [/^\/golf\/dashboard\/players\/[^/]+(\/.*)?$/, ['coach']],
    [/^\/golf\/dashboard\/coachhelm\/(chat|qualifying\/[^/]+)$/, both],
    [/^\/golf\/dashboard\/coachhelm\/genome\/[^/]+$/, ['coach']],
    // Rebuilt for one role and moved for the other (What's new and Live, a player to Home): the segment must render for
    // its redirect to run. Team stats (/stats/team) is not here: next.config.mjs sends both roles to /stats first.
    [/^\/golf\/dashboard\/(whats-new|live)$/, ['player']],
    // L-004 (owner, 18 Nov 2026): a role's dead ends go to that role's nearest page instead of a lock. Only the addresses
    // not rebuilt for that role are rows here; New qualifier and Tournaments' pages are rebuilt for both, so the frame
    // already renders them and their layouts' redirects run.
    [/^\/golf\/dashboard\/coachhelm\/genome\/compare$/, ['player']],
    [/^\/golf\/dashboard\/recruiting$/, ['player']],
    [/^\/golf\/dashboard\/(classes|rounds\/(new|recover))$/, ['coach']],
  ];
  return { coach: rows.filter(([, r]) => r.includes('coach')).map(([re]) => re), player: rows.filter(([, r]) => r.includes('player')).map(([re]) => re) };
})();

/** An old address on its way somewhere for `role` (either role when none is given). */
export function isAliased(pathname: string, role?: ChRole): boolean {
  const path = pathname.replace(/\/$/, '');
  const roles: ChRole[] = role ? [role] : ['coach', 'player'];
  return roles.some((r) => CH_ALIASED_ROUTES[r].some((re) => re.test(path)));
}

/**
 * The real top-level folders of the dashboard (each holds a page): an address outside them is a mistyped one, and gets
 * "We couldn't find that" (the dashboard's not-found page, CH-1306) rather than "hasn't been rebuilt yet" (F-0025). A
 * guard test keeps this in step with src/app/golf/(dashboard)/dashboard.
 */
export const CH_DASHBOARD_SEGMENTS: readonly string[] = [
  'calendar',
  'classes',
  'coachhelm',
  'courses',
  'intelligence',
  'live',
  'messages',
  'players',
  'practice',
  'qualifiers',
  'recruiting',
  'roster',
  'rounds',
  'settings',
  'stats',
  'team',
  'team-hub',
  'tournaments',
  'whats-new',
];

export function isKnownDashboardPath(pathname: string): boolean {
  const seg = pathname.replace(/^\/golf\/dashboard\/?/, '').split('/')[0] ?? '';
  return seg === '' || CH_DASHBOARD_SEGMENTS.includes(seg);
}

/**
 * Parameters only a coach's view reads (F-0066). A player opened with one sees their own view anyway (Stats ignores
 * `?player=` for a player), so the address drops it. Messages is not here: its `?player=`/`?user=` deep links are both
 * roles'.
 */
export const CH_COACH_ONLY_PARAMS: Readonly<Record<string, readonly string[]>> = {
  '/golf/dashboard/stats': ['player'],
  '/golf/dashboard/coachhelm': ['player'],
  '/golf/dashboard/rounds/course': ['player'],
};

/** `search` without the coach-only parameters of `pathname`, for a player; unchanged for a coach. */
export function withoutCoachParams(pathname: string, search: string, role: ChRole): string {
  if (role !== 'player') return search;
  const path = pathname.replace(/\/$/, '');
  const drop = Object.entries(CH_COACH_ONLY_PARAMS).find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`))?.[1];
  if (!drop) return search;
  const params = new URLSearchParams(search);
  for (const k of drop) params.delete(k);
  return params.toString();
}

export function isRebuilt(pathname: string, role: ChRole = 'coach'): boolean {
  const path = pathname.replace(/\/$/, '') || '/';
  if (CH_REBUILT_ROUTES[role].includes(path)) return true;
  if (path === CH_TOURNAMENTS_EXACT || CH_TOURNAMENTS_CHILDREN.test(path)) return true;
  if (CH_REBUILT_PATTERNS[role].some((re) => re.test(path))) return true;
  return Object.entries(CH_REBUILT_CHILDREN).some(([parent, child]) => CH_REBUILT_ROUTES[role].includes(parent) && child.test(path));
}

/**
 * The dynamic children of rebuilt screens, whatever their id looks like (GAP-R-03). `isRebuilt` matches only a well-formed
 * uuid, which is right for link targets; but an address with a malformed id is still that screen's, and its segment answers
 * for itself (its own not-found), so the frame renders it instead of "not rebuilt". /rounds/new and /rounds/recover are not
 * ids, and stay with `isRebuilt`.
 */
const CH_DYNAMIC_CHILDREN: Record<ChRole, readonly RegExp[]> = {
  coach: [/^\/golf\/dashboard\/qualifiers\/[^/]+(\/(edit|selection))?$/, /^\/golf\/dashboard\/rounds\/(?!(new|recover|continue|course)$)[^/]+$/],
  player: [/^\/golf\/dashboard\/qualifiers\/[^/]+(\/(edit|selection))?$/, /^\/golf\/dashboard\/rounds\/(?!(new|recover|continue|course)$)[^/]+$/, /^\/golf\/dashboard\/rounds\/continue\/[^/]+$/],
};
const CH_TOURNAMENTS_DYNAMIC = /^\/golf\/dashboard\/tournaments\/[^/]+(\/(edit|lineup|live))?$/;

/** A player's own round flow (log, recover, continue): a coach there is told only players log rounds (CH-11390, GAP-R-12). */
export function isPlayerRoundFlow(pathname: string): boolean {
  return /^\/golf\/dashboard\/rounds\/(new|recover|continue\/[^/]+)$/.test(pathname.replace(/\/$/, ''));
}

/** An address under a rebuilt screen's dynamic child, id well-formed or not: the frame renders its segment (GAP-R-03). */
export function isRebuiltDynamicChild(pathname: string, role: ChRole = 'coach'): boolean {
  const path = pathname.replace(/\/$/, '') || '/';
  if (CH_DYNAMIC_CHILDREN[role].some((re) => re.test(path))) return true;
  return CH_TOURNAMENTS_DYNAMIC.test(path);
}

/** A link target only once its screen is rebuilt; until then the control isn't rendered. */
export function rebuiltHref(href: string, role: ChRole = 'coach'): string | null {
  return isRebuilt(href.split('?')[0] ?? href, role) ? href : null;
}

/** The pushed top bar a phone page draws with its `PhoneTop`: a back link named for where it goes, and the title. */
export interface ChPhonePushedTop {
  back: string;
  title: string;
  /** The page draws its large title itself, so the bar's title is for VoiceOver only (Settings). */
  quiet?: boolean;
  /** Where Back goes from a page below another one; without it, Back steps back to wherever the user came from (D-41). */
  parent?: string;
  /** A full-page form: Back is its plain "Cancel", and its submit joins the bar with the form. */
  form?: boolean;
}

const UUID = '[0-9a-f-]{36}';
const QUALIFIER_NEW = /^\/golf\/dashboard\/qualifiers\/new$/;
const QUALIFIER_EDIT = new RegExp(`^(/golf/dashboard/qualifiers/${UUID})/edit$`, 'i');
/** Pages below another page that push in over it on the phone, as their `PhoneTop` draws them. The forms and Manage
 * selections are the coach's: a player there gets the coach-only notice under the plain bar. */
const PUSHED_BELOW: ReadonlyArray<{ path: RegExp; top: (role: ChRole, m: RegExpExecArray) => ChPhonePushedTop | null }> = [
  { path: QUALIFIER_NEW, top: (role) => (role === 'coach' ? { back: 'Cancel', title: 'New qualifier', parent: '/golf/dashboard/qualifiers', form: true } : null) },
  { path: QUALIFIER_EDIT, top: (role, m) => (role === 'coach' ? { back: 'Cancel', title: 'Edit qualifier', parent: m[1], form: true } : null) },
  { path: new RegExp(`^/golf/dashboard/qualifiers/${UUID}$`, 'i'), top: () => ({ back: 'Qualifiers', title: 'Qualifier', parent: '/golf/dashboard/qualifiers' }) },
  {
    path: new RegExp(`^(/golf/dashboard/qualifiers/${UUID})/selection$`, 'i'),
    top: (role, m) => (role === 'coach' ? { back: 'Qualifier', title: 'Selections', parent: m[1] } : null),
  },
  {
    path: new RegExp(`^/golf/dashboard/rounds/${UUID}$`, 'i'),
    // No parent: a round opens from Stats, Rounds, Home or Team, and Back returns to whichever it was (D-41, FID-STATS-5).
    top: () => ({ back: 'Back', title: 'Round' }),
  },
  // Live names Home in its bar and goes there (LiveViewPhone). Without this row its bar loaded as a root's, title at the left.
  { path: /^\/golf\/dashboard\/live$/, top: (role) => (role === 'coach' ? { back: 'Home', title: 'Live', parent: '/golf/dashboard' } : null) },
  { path: /^\/golf\/dashboard\/rounds\/recover$/, top: () => ({ back: 'Rounds', title: 'Recover', parent: '/golf/dashboard/rounds' }) },
  // No parent: a plan opens from Ask, a push, Documents or Calendar, and Back returns to whichever it was (D-41). The
  // link is named as the page names it (PlanPageActions: "Practice"), so the bar does not change when the page arrives.
  // The bar's title is the plan's own name, which the address does not carry: the stand-in says nothing rather than
  // "Practice plan" for a moment and then the name (the builder's bar too).
  { path: /^\/golf\/dashboard\/practice\/plan\/[^/]+$/, top: () => ({ back: 'Practice', title: '' }) },
  { path: /^\/golf\/dashboard\/practice\/drills\/[^/]+$/, top: () => ({ back: 'Drills', title: 'Drill', parent: '/golf/dashboard/practice/drills' }) },
  { path: /^\/golf\/dashboard\/practice\/print\/([^/]+)$/, top: (role, m) => (role === 'coach' ? { back: 'Plan', title: 'Print', parent: `/golf/dashboard/practice/plan/${m[1]}` } : null) },
  { path: /^\/golf\/dashboard\/practice\/format$/, top: (role) => (role === 'coach' ? { back: 'Practice', title: 'Plan format' } : null) },
  { path: /^\/golf\/dashboard\/practice\/plan\/[^/]+\/edit$/, top: (role) => (role === 'coach' ? { back: 'Practice', title: '', parent: '/golf/dashboard/practice' } : null) },
  // P-7: no parent, so Back steps back to the round or the library it came from (D-41).
  { path: /^\/golf\/dashboard\/rounds\/course\/[^/]+$/, top: (role) => ({ back: role === 'coach' ? 'Round' : 'Rounds', title: 'Course' }) },
  // F-03: Practice hours opens from Calendar's More and goes back to it.
  { path: /^\/golf\/dashboard\/calendar\/hours$/, top: (role) => ({ back: 'Calendar', title: role === 'coach' ? 'Practice hours' : 'Your practice hours', parent: '/golf/dashboard/calendar' }) },
];

const SETTINGS = '/golf/dashboard/settings';
/** Settings' old addresses open a section of the one page, as their routes pass it (`initialSection`). */
const SETTINGS_OLD: Readonly<Record<string, Record<ChRole, string>>> = {
  '/golf/dashboard/settings/notifications': { coach: 'notifications', player: 'notifications' },
  '/golf/dashboard/settings/coaching-intelligence': { coach: 'coachhelm', player: 'account' },
};

/**
 * Settings on the phone (SettingsPhone): the list goes back to More; a section the address names (`?section=`, or an old
 * address) opens pushed over it and goes back to the list. Its bar's title is for VoiceOver only, as the page draws it.
 */
function settingsTop(path: string, role: ChRole, search: URLSearchParams | null | undefined): ChPhonePushedTop | null {
  const old = SETTINGS_OLD[path];
  if (path !== SETTINGS && !old) return null;
  const wanted = search?.get('section') ?? old?.[role] ?? null;
  const section = SETTINGS_SECTIONS[role].find((s) => s.id === wanted);
  return section ? { back: 'Settings', title: section.label, quiet: true, parent: SETTINGS } : null;
}

/**
 * The pushed bar a phone address draws, so the shell can draw it before the page arrives (CH-1402): a page below
 * another goes back to it, a full-page form has its Cancel. `search` is the address's query, for the bars it decides:
 * a Settings section, a coach's player on Stats. Null for a section's own page (every section is a root on the strip,
 * section-strip.md) and for anything that draws its own chrome (a new round, the round itself). Keep in step with the
 * pages' `PhoneTop`s.
 */
export function phonePushedTop(pathname: string, role: ChRole, search?: URLSearchParams | null): ChPhonePushedTop | null {
  const path = pathname.replace(/\/$/, '') || '/';
  if (path.startsWith(SETTINGS)) return settingsTop(path, role, search);
  // A coach's player, opened from the team, Home or a round (`?player=`): back to the team (StatsPlayerPhone).
  if (role === 'coach' && path === '/golf/dashboard/stats' && search?.get('player')) return { back: 'Team', title: 'Player stats', parent: path };
  for (const p of PUSHED_BELOW) {
    const m = p.path.exec(path);
    if (m) return p.top(role, m);
  }
  return null;
}

/** A player entering a round: new round, the round itself, and the rounds this phone still holds. Marks the frame `data-ch-entry`, which keeps shot entry's look out of shared restyles. */
export function shotEntry(pathname: string): boolean {
  return /^\/golf\/dashboard\/rounds\/(?:new|recover|continue(?:\/[^/]+)?)\/?$/.test(pathname);
}

/**
 * A full-screen flow on the phone hides the tab bar from its address's first frame, as its page does once it is up
 * (`usePhoneTabsHidden`): the coach's qualifier forms, and a player's new round and the round itself (P011 111903), so
 * the bar doesn't show while it loads and leave as it arrives (CH-1402).
 */
export function phoneFullScreen(pathname: string, role: ChRole): boolean {
  const path = pathname.replace(/\/$/, '') || '/';
  if (role === 'coach') return QUALIFIER_NEW.test(path) || QUALIFIER_EDIT.test(path);
  return path === '/golf/dashboard/rounds/new' || new RegExp(`^/golf/dashboard/rounds/continue/${UUID}$`, 'i').test(path);
}
