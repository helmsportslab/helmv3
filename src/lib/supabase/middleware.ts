import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getPublishableKey } from '@/lib/supabase/keys.mjs';
import { isNativeWebOnlyRoute } from '@/lib/native/account-creation-routes';
import {
  SUPABASE_TRACE_PROPAGATION,
  withSupabaseTracing,
} from '@/lib/observability/supabase-tracing';
import { ACTIVE_BASEBALL_TEAM_COOKIE } from '@/lib/baseball/active-context-shared';
import { getDefaultProgramSettings } from '@/lib/baseball/program-type-variants';
// Pure/isomorphic (no node deps) — safe on the edge runtime this file targets.
import { isPathnameModuleDisabled } from '@/lib/baseball/product-modules';
import { evaluateAdminGate, isAdminPath } from '@/lib/admin/super-admin-shared';
import {
  DEMO_SESSION_IDLE_TIMEOUT_MS,
  NATIVE_APP_SESSION_IDLE_TIMEOUT_MS,
  SESSION_IDLE_COOKIE,
  SESSION_IDLE_COOKIE_MAX_AGE_S,
  SESSION_IDLE_TIMEOUT_MS,
  isSessionIdleExpired,
  parseLastActivity,
} from '@/lib/auth/session-idle-shared';
import { getUserFromClaimsResilient } from '@/lib/auth/resilient-get-user';
import { golfOldAddress, golfRedirectRole, isGolfOldAddress } from '@/lib/golf/old-addresses';
import {
  isBounceWhenAuthedRoute,
  resolvePostAuthDestination,
} from '@/lib/auth/post-auth-destination';
import { golfReturnPath, isGolfDashboardPath } from '@/lib/auth/golf-return-path';
import { isDemoMetadataUser, type ProbedUser } from '@/lib/demo/gate-probe';
import { isDemoCoachEmail } from '@/lib/demo/config.server';
import { isBaseballDemoCoachEmail } from '@/lib/demo/baseball-config.server';

/**
 * STAFF_CAPABILITY_ROUTES — the middleware mirror of every nav-registry entry
 * that declares a `requiredCapability`, mapping its route href to the baseball
 * capability key a staffer must hold to reach it. This is the defense-in-depth
 * layer: an unauthorized staffer is redirected BEFORE the page renders, not just
 * shown the page's own authorized:false envelope.
 *
 * CONTRACT (locked by nav-capability-gating.test.ts):
 *   - every BASEBALL_NAV_REGISTRY entry with a requiredCapability appears here
 *     with the SAME capability;
 *   - every entry here maps to a known capability and a real registry surface,
 *     EXCEPT the allowlisted finer write sub-route /baseball/dashboard/stats/upload
 *     (a write sub-route of Stats Center with no own registry row).
 *
 * Pure config — no DB. Edits to the registry's requiredCapability map must be
 * mirrored here or CI fails.
 *
 * updateSession enforces this map for authenticated Baseball dashboard requests.
 */
export const STAFF_CAPABILITY_ROUTES: Array<[string, string]> = [
  ['/baseball/dashboard/import', 'can_manage_imports'],
  ['/baseball/dashboard/practice-effectiveness', 'can_manage_practice'],
  ['/baseball/dashboard/postgame', 'can_manage_stats'],
  ['/baseball/dashboard/decision-room', 'can_manage_settings'],
  ['/baseball/dashboard/settings/staff', 'can_invite_staff'],
  ['/baseball/dashboard/settings/program', 'can_manage_settings'],
  ['/baseball/dashboard/compare', 'can_manage_roster'],
  ['/baseball/dashboard/comparisons', 'can_manage_roster'],
  ['/baseball/dashboard/scout-packets', 'can_export_reports'],
  ['/baseball/dashboard/academics', 'can_view_academics'],
  ['/baseball/dashboard/organization', 'can_manage_settings'],
  ['/baseball/dashboard/teams', 'can_manage_settings'],
  ['/baseball/dashboard/program', 'can_manage_settings'],
  // Allowlisted write sub-route of Stats Center (no own registry entry).
  ['/baseball/dashboard/stats/upload', 'can_manage_stats'],
];

/**
 * Determine which sport context from the URL
 */
function getSportFromPath(pathname: string): 'baseball' | 'golf' | 'lifting' | null {
  if (pathname.startsWith('/baseball')) return 'baseball';
  if (pathname.startsWith('/golf')) return 'golf';
  if (pathname.startsWith('/lifting')) return 'lifting';
  return null;
}

/**
 * True when `user`'s CURRENT session belongs to a shared demo account for a
 * sport that has a demo gate (golf, baseball — lifting has none). An expired
 * demo session has nowhere to "sign in again" (the visitor never had a
 * password), so the idle-timeout redirect below routes these back to the
 * sport's /demo gate instead of the dead-end password login (#918).
 *
 * Checks `user_metadata.is_demo` first (set by `enterDemo` /
 * `enterBaseballDemo` right after sign-in, readable without a secret) and
 * falls back to an email match against the server-only demo credentials —
 * covers a session established before this fix shipped, which won't carry
 * the metadata flag yet.
 */
function isDemoContextUser(user: ProbedUser, sport: 'baseball' | 'golf' | 'lifting' | null): boolean {
  if (sport !== 'golf' && sport !== 'baseball') return false;
  if (isDemoMetadataUser(user)) return true;
  return sport === 'golf'
    ? isDemoCoachEmail(user.email)
    : isBaseballDemoCoachEmail(user.email);
}

/**
 * The single definition of "this session has been idle too long".
 *
 * Extracted because TWO decisions now depend on it and they must never drift:
 * the idle-reauth gate further down, and the authed-user-on-a-sign-in-page
 * bounce. Getting the second one wrong is a redirect loop rather than a cosmetic
 * bug — an idle session bounced to the dashboard gets bounced straight back to
 * login, on the one page that could have fixed it (see #730).
 *
 * `sessionYoungerThanWindow` is load-bearing and easy to drop when reimplementing
 * this: sb_last_activity is a 30-day cookie that survives sign-out and sign-in,
 * so a stale marker from a PREVIOUS session otherwise reads as "idle" minutes
 * after a fresh login (2026-07-20 incident: repeated "signed out after ~2
 * minutes" on the admin CRM).
 */
function isIdleExpiredSession(args: {
  user: ProbedUser & { last_sign_in_at?: string | null };
  sport: 'baseball' | 'golf' | 'lifting' | null;
  lastActivity: number | null;
  now: number;
  isNativeApp?: boolean;
}): boolean {
  const { user, sport, lastActivity, now, isNativeApp = false } = args;
  // Demo visitors get the longer window so a prospect can evaluate the app,
  // switch to another task, and return without being bounced to the gate.
  // The native app gets the longest: closing it is routine, not walking away
  // from a shared terminal (see NATIVE_APP_SESSION_IDLE_TIMEOUT_MS). Demo
  // still wins when both apply — a demo visitor inside the app is still a
  // shared account.
  const idleTimeoutMs = isDemoContextUser(user, sport)
    ? DEMO_SESSION_IDLE_TIMEOUT_MS
    : isNativeApp
      ? NATIVE_APP_SESSION_IDLE_TIMEOUT_MS
      : SESSION_IDLE_TIMEOUT_MS;
  const lastSignInMs = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : NaN;
  const sessionYoungerThanWindow =
    Number.isFinite(lastSignInMs) && now - lastSignInMs < idleTimeoutMs;
  return !sessionYoungerThanWindow && isSessionIdleExpired(lastActivity, now, idleTimeoutMs);
}

/**
 * Native app requests use the same auth/access policy as desktop web for app
 * routes, but are kept away from marketing/pricing surfaces.
 */
const NATIVE_UA_MARKER = 'HelmSportsLabsApp';
const APP_ROUTE_PREFIXES = [
  '/golf',
  '/baseball',
  '/admin',
  '/api',
  '/auth',
  '/support',
  '/privacy',
  '/terms',
  '/dev',
] as const;

function isNativeUserAgent(request: NextRequest): boolean {
  const ua = request.headers.get('user-agent') ?? '';
  return ua.includes(NATIVE_UA_MARKER);
}

// The native web-view loads these from the origin root — a 307 to /golf/login
// makes WebKit drop the service-worker script and the manifest, which is what
// broke the iOS app's SW/manifest/offline page from 2026-07-01 through
// 2026-09-17. Kept in sync with src/proxy.ts's APP_SHELL_FILES (the proxy now
// skips these before updateSession, and its matcher leaves them out).
const NATIVE_SHELL_RESOURCES = ['/sw.js', '/manifest.json', '/offline.html', '/monitoring', '/warm'];

function isMarketingRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  if (NATIVE_SHELL_RESOURCES.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return false;
  }
  // Any file-extension path (`.js`, `.css`, `.json`, image, font) is a static
  // resource the web view loads for the app — never a marketing page.
  if (/\.[a-z0-9]+$/i.test(pathname)) return false;
  return !APP_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Program-aware Baseball route gates. These mirror the server page guards and
 * intentionally do not read viewport or mobile/desktop state.
 */
type BaseballProgramType = 'college' | 'high_school' | 'showcase' | 'juco' | 'academy' | 'club';
const BASEBALL_PROGRAM_TYPES = new Set<string>([
  'college',
  'high_school',
  'showcase',
  'juco',
  'academy',
  'club',
]);
const RECRUITING_ROUTES = [
  '/baseball/dashboard/discover',
  '/baseball/dashboard/watchlist',
  '/baseball/dashboard/pipeline',
  '/baseball/dashboard/compare',
  '/baseball/dashboard/comparisons',
  '/baseball/dashboard/college-interest',
  '/baseball/dashboard/scout-packets',
  '/baseball/dashboard/camps',
];
const ORG_ROUTES = [
  '/baseball/dashboard/organization',
  '/baseball/dashboard/teams',
  '/baseball/dashboard/events',
];
const ACADEMICS_ROUTES = ['/baseball/dashboard/academics'];
const LEGACY_TEAM_ROUTES = ['/baseball/dashboard/team'];
const RECRUITING_PROGRAM_TYPES = new Set<BaseballProgramType>([
  'college',
  'juco',
  'showcase',
  'academy',
  'club',
]);
const ORG_PROGRAM_TYPES = new Set<BaseballProgramType>(['showcase', 'academy', 'club']);
/** Canonical coach dashboard landing (replaces legacy /baseball/dashboard/team). */
const COACH_HOME = '/baseball/dashboard/command-center';
const PLAYER_HOME = '/baseball/player/today';

/**
 * Bookmark-compat redirects for legacy per-type landing stubs removed once the
 * canonical Fairway dashboard routes shipped. Checked before auth so old links
 * never 404.
 */
const LEGACY_BASEBALL_ROUTE_REDIRECTS: Readonly<Record<string, string>> = {
  '/baseball/coach/college': COACH_HOME,
  '/baseball/coach/high-school': COACH_HOME,
  '/baseball/coach/juco': COACH_HOME,
  '/baseball/coach/showcase': COACH_HOME,
  '/baseball/player/college': PLAYER_HOME,
  '/baseball/player/high-school': PLAYER_HOME,
  '/baseball/player/juco': PLAYER_HOME,
  '/baseball/player/showcase': PLAYER_HOME,
  '/baseball/dashboard/team/high-school': COACH_HOME,
  '/baseball/dashboard/stats/games/new': '/baseball/dashboard/stats/games/create',
};

function legacyBaseballRedirectTarget(pathname: string): string | null {
  return LEGACY_BASEBALL_ROUTE_REDIRECTS[pathname] ?? null;
}

/**
 * Exact marketing-root paths: the site root plus each sport's bare landing
 * page. Deliberately exact-match only — `/baseball/anything-else` is an app
 * route, not the marketing root.
 */
const MARKETING_ROOT_PATHS = new Set(['/', '/baseball', '/golf', '/lifting']);

/**
 * Segment names shared by every sport's (auth) route group. No live session
 * is required (or expected) on any of these — a signed-in-but-idle visitor
 * revisiting /baseball/login, /golf/signup, /auth/callback, etc. must never
 * be app-level idle-bounced off the very page that lets them sign back in.
 */
const AUTH_ROUTE_SEGMENTS = new Set([
  'login',
  'signup',
  'forgot-password',
  'reset-password',
  'confirm-email',
  'complete-signup',
  'callback',
  'demo',
  'welcome',
]);

/**
 * The (player-dashboard) route group's literal segments. This is
 * BaseballHelm's entire private, authenticated player app (PLAYER_HOME is
 * '/baseball/player/today') and lives under the SAME /baseball/player/*
 * URL prefix as the sibling (public)/player/[id] dynamic profile route.
 * Next.js always resolves a literal segment match ahead of a dynamic
 * sibling, so these four segments can never resolve to the public profile
 * page — any OTHER /baseball/player/<x> segment is the public route.
 */
const PRIVATE_BASEBALL_PLAYER_APP_SEGMENTS = new Set(['today', 'practice', 'timeline', 'passport']);

/**
 * BaseballHelm's (public) route groups: no-auth-required profile/report
 * pages meant to be viewed by anyone with the link (recruiters, family,
 * boosters). Guards the /baseball/player/<x> boundary against
 * PRIVATE_BASEBALL_PLAYER_APP_SEGMENTS above so the private player app is
 * never misclassified as public.
 */
function isPublicBaseballRoute(pathname: string): boolean {
  const [, section, id] = pathname.split('/').filter(Boolean);
  if (section === 'player') return id !== undefined && !PRIVATE_BASEBALL_PLAYER_APP_SEGMENTS.has(id);
  if (section === 'team' || section === 'program' || section === 'packet') return id !== undefined;
  return false;
}

/**
 * True for routes that must NEVER trigger the app-level idle-reauth bounce:
 * marketing roots, every sport's (auth) flows, and BaseballHelm's (public)
 * profile groups. Deliberately narrow — everything else under a sport
 * prefix (including the player-dashboard, coach/player onboarding, and
 * admin sub-app surfaces) is a genuinely authenticated surface and MUST
 * stay in scope for the idle-reauth gate below.
 *
 * See #872 fix-backlog: an earlier version of this gate keyed on
 * isDashboardRoute instead of this predicate, which silently exempted
 * BaseballHelm's entire player-facing app
 * (/baseball/player/{today,practice,timeline,passport}, none of which live
 * under a dashboard route) from idle-reauth, reintroducing the #730
 * shared-device exposure for players.
 */
function isPublicRoute(pathname: string, sport: 'baseball' | 'golf' | 'lifting' | null): boolean {
  if (MARKETING_ROOT_PATHS.has(pathname)) return true;
  if (!sport) return false;
  const section = pathname.split('/').filter(Boolean)[1];
  if (section !== undefined && AUTH_ROUTE_SEGMENTS.has(section)) return true;
  return sport === 'baseball' && isPublicBaseballRoute(pathname);
}

/**
 * Check if user is authorized to access the requested route based on their role
 */
interface SupabaseClient {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: Error | null }>;
        single: () => Promise<{ data: Record<string, unknown> | null; error: Error | null }>;
      };
      in?: (column: string, values: string[]) => {
        order: (column: string, options?: { ascending?: boolean }) =>
          Promise<{ data: Record<string, unknown>[] | null; error: Error | null }>;
      };
    };
  };
}

function pathStartsWithAny(pathname: string, routes: readonly string[]) {
  return routes.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function normalizeProgramType(raw: unknown): BaseballProgramType | null {
  return typeof raw === 'string' && BASEBALL_PROGRAM_TYPES.has(raw)
    ? (raw as BaseballProgramType)
    : null;
}

function routeCapability(pathname: string): string | null {
  let best: { route: string; cap: string } | null = null;
  for (const [route, cap] of STAFF_CAPABILITY_ROUTES) {
    if ((pathname === route || pathname.startsWith(`${route}/`)) && (!best || route.length > best.route.length)) {
      best = { route, cap };
    }
  }
  return best?.cap ?? null;
}

function staffHasCapability(row: Record<string, unknown>, cap: string): boolean {
  const status = typeof row.status === 'string' ? row.status : null;
  if (status && ['suspended', 'removed', 'invited'].includes(status)) return false;
  if (row.is_primary === true || row.is_head_coach === true) return true;
  if (row[cap] === true) return true;
  if (cap === 'can_message_players' && row.can_message_team === true) return true;

  const json = row.capabilities;
  if (Array.isArray(json)) {
    return json.includes(cap) || (cap === 'can_message_players' && json.includes('can_message_team'));
  }
  if (json && typeof json === 'object') {
    const caps = json as Record<string, unknown>;
    return caps[cap] === true || (cap === 'can_message_players' && caps.can_message_team === true);
  }
  return false;
}

async function checkRouteAuthorization(
  supabase: SupabaseClient,
  user: { id: string },
  pathname: string,
  activeTeamCookie: string | null,
  requestUrl: string,
): Promise<{ authorized: boolean; redirectTo?: string }> {
  const isRecruitingRoute = pathStartsWithAny(pathname, RECRUITING_ROUTES);
  const isOrgRoute = pathStartsWithAny(pathname, ORG_ROUTES);
  const isAcademicsRoute = pathStartsWithAny(pathname, ACADEMICS_ROUTES);
  const isLegacyTeamRoute = pathStartsWithAny(pathname, LEGACY_TEAM_ROUTES);
  const requiredCapability = routeCapability(pathname);
  const moduleClosed = isPathnameModuleDisabled(pathname);

  // `moduleClosed` MUST be part of this early-return condition, or the
  // product-module gate further down this function is unreachable for exactly
  // the routes its own comment says it exists to cover.
  //
  // The local RECRUITING_ROUTES list above is deliberately narrower than the
  // central registry: it omits /colleges, /journey, /scouting and /activate. Any
  // route that is module-owned but appears in NEITHER that list NOR
  // STAFF_CAPABILITY_ROUTES therefore satisfied every `!` below and returned
  // `authorized: true` — the module check at line ~415 never ran for a single
  // one of them. Those four doors happened to stay shut only because each page
  // carries its own guard, so this was a dead second layer, not an open door.
  //
  // Deliberately NOT hoisted to a `return` of its own here. Refusing before the
  // baseball_coaches lookup below is cheaper, but it is also seat-blind: a
  // PLAYER on /colleges, /journey or /activate (all player surfaces) would be
  // sent to COACH_HOME. Falling through means the lookup separates the seats
  // first — a player gets PLAYER_HOME, a coach reaches the module gate and gets
  // COACH_HOME — which is what each page's own guard already does today.
  if (
    !isRecruitingRoute &&
    !isOrgRoute &&
    !isAcademicsRoute &&
    !isLegacyTeamRoute &&
    !requiredCapability &&
    !moduleClosed
  ) {
    return { authorized: true };
  }

  if (isLegacyTeamRoute) {
    return { authorized: false, redirectTo: COACH_HOME };
  }

  // Fetch coach profile. Player-only users should land on the player home
  // rather than bouncing through a coach-only destination.
  const { data: coach, error } = await supabase
    .from('baseball_coaches')
    .select('id, coach_type')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    // maybeSingle() resolves "no row" as { data: null, error: null }, so a
    // truthy error here is always a genuine query failure (not a missing
    // profile) that was otherwise silently folded into the same PLAYER_HOME
    // redirect below. Best-effort visibility only — routing is unchanged.
    const key = process.env.INTERNAL_LOG_KEY;
    if (key) {
      fetch(new URL('/api/internal/log-auth-failure', requestUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-internal-log-key': key },
        body: JSON.stringify({
          message: `checkRouteAuthorization baseball_coaches query failed: ${error.message}`.slice(0, 2000),
          pathname,
        }),
      }).catch(() => {});
    }
  }

  if (error || !coach) {
    return { authorized: false, redirectTo: PLAYER_HOME };
  }

  const coachId = String(coach.id);
  const staffRowsResult = await supabase
    .from('baseball_team_coach_staff')
    .select('*')
    .eq('coach_id', coachId);
  const staffRows = (staffRowsResult as unknown as { data?: Record<string, unknown>[] | null }).data ?? [];
  const staffRow =
    (activeTeamCookie ? staffRows.find((row) => row.team_id === activeTeamCookie) : undefined) ??
    staffRows[0] ??
    null;

  if (!staffRow?.team_id) {
    return { authorized: false, redirectTo: COACH_HOME };
  }

  const { data: team } = await supabase
    .from('baseball_teams')
    .select('program_type, team_type')
    .eq('id', String(staffRow.team_id))
    .maybeSingle();
  // Effective program mode with a defense-in-depth fallback: program_type is the
  // controlling setting, but if it is ever null/absent (e.g. the demo team, created
  // with team_type:'college' but no program_type, or a pre-backfill/transient read
  // gap) we derive it from the always-present team_type enum. Otherwise a real
  // college coach is silently stripped of Pipeline/Discover/Watchlist/Compare and
  // bounced to the Command Center even though the sidebar advertises them.
  // nav-context.ts derives the SAME effective type, so nav visibility and route
  // gating share one source of truth. This resolves the mode; it does NOT weaken
  // the gate — a high_school program still fails the recruiting check below.
  const programType =
    normalizeProgramType(team?.program_type) ?? normalizeProgramType(team?.team_type);

  if (requiredCapability && !staffHasCapability(staffRow, requiredCapability)) {
    return {
      authorized: false,
      redirectTo: COACH_HOME,
    };
  }

  // PRODUCT-MODULE gate (recruiting sunset 2026-07-29). Checked BEFORE the
  // program-type gate below and driven off the central registry rather than
  // the local RECRUITING_ROUTES list, which is incomplete — it omits
  // /colleges, /journey, /scouting, /analytics and /activate, all of which are
  // recruiting surfaces. Hiding a nav link is not closing a door: a buyer
  // typing a URL must not reach a withdrawn module.
  //
  // Scoped by pathname, so golf/admin/lifting routes are unaffected. Reached
  // for module-owned routes because `moduleClosed` is now part of the
  // early-return condition at the top of this function — see the note there for
  // why the check lives HERE, after the seat is known, rather than up front.
  if (moduleClosed) {
    return {
      authorized: false,
      redirectTo: COACH_HOME,
    };
  }

  if (isRecruitingRoute && (!programType || !RECRUITING_PROGRAM_TYPES.has(programType))) {
    return {
      authorized: false,
      redirectTo: COACH_HOME
    };
  }

  if (isOrgRoute && (!programType || !ORG_PROGRAM_TYPES.has(programType))) {
    return {
      authorized: false,
      redirectTo: COACH_HOME,
    };
  }

  if (isAcademicsRoute) {
    // Academics is a capability-gated feature module (`can_view_academics`,
    // enforced above), not a program-type-only surface (fixes #508 — college
    // programs were hard-blocked here even though nav + program-type
    // defaults enable Academics for them). Every program type can turn the
    // module on/off via `baseball_program_settings.academics_module_enabled`.
    // College/JUCO default it ON, HS/showcase/academy/club default it OFF,
    // but a team can override that default either way, so read the team's
    // actual persisted setting instead of hard-coding a single allowed
    // program type. Falls back to the program-type default only when the
    // team has no settings row yet (matches getProgramSettings' lazy-create
    // behavior).
    const { data: settings } = await supabase
      .from('baseball_program_settings')
      .select('academics_module_enabled')
      .eq('team_id', String(staffRow.team_id))
      .maybeSingle();
    const raw = (settings as { academics_module_enabled?: unknown } | null)?.academics_module_enabled;
    const academicsEnabled =
      typeof raw === 'boolean'
        ? raw
        : getDefaultProgramSettings(programType ?? 'college').academics_module_enabled;

    if (!academicsEnabled) {
      return { authorized: false, redirectTo: COACH_HOME };
    }
  }

  return { authorized: true };
}

/**
 * Create a Supabase client for use in Middleware
 * This refreshes the user's session and is called on every route
 */
export async function updateSession(request: NextRequest) {
  // Layouts are never handed searchParams, so the Clubhouse alias redirects
  // (src/clubhouse/routes/alias.ts) read the query from this request header.
  // Set on the request itself (always overwriting a client-sent value) so every
  // `NextResponse.next({ request })` below, including the one setAll rebuilds
  // with refreshed cookies, forwards it.
  request.headers.set('x-helm-search', request.nextUrl.search);
  const pathname = request.nextUrl.pathname;
  const sport = getSportFromPath(pathname);
  const onAdminPath = isAdminPath(pathname);

  if (sport === 'baseball') {
    const legacyTarget = legacyBaseballRedirectTarget(pathname);
    if (legacyTarget) {
      return NextResponse.redirect(new URL(legacyTarget, request.url));
    }
  }

  if (isNativeUserAgent(request) && (isMarketingRoute(pathname) || isNativeWebOnlyRoute(pathname))) {
    return NextResponse.redirect(new URL('/golf/login', request.url));
  }

  // Public routes that don't need any session handling at all
  const isStaticPublicRoute = pathname === '/';

  // Allow truly static public routes without any session handling
  if (isStaticPublicRoute) {
    return NextResponse.next({
      request,
    });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url || /placeholder\.supabase\.co/i.test(url)) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is missing or a placeholder. Check Vercel env.');
  }
  // New-format publishable key first, legacy anon-key JWT as fallback — see
  // src/lib/supabase/keys.mjs. Both are literal `process.env.X` reads inside
  // that module (required for this Edge Runtime to bundle them at all).
  const anonKey = getPublishableKey();

  let supabaseResponse = NextResponse.next({
    request,
  });

  // This is the proxy/edge client (src/proxy.ts -> updateSession). Trace
  // propagation works on the edge runtime because @sentry/vercel-edge calls
  // `propagation.setGlobalPropagator(new SentryPropagator())`, so supabase-js
  // has a real OpenTelemetry context to read `traceparent` from.
  //
  // The 1_500ms GoTrue budget below is UNCHANGED and load-bearing — middleware
  // runs in front of every document request and a longer budget previously
  // blanked the whole authenticated app.
  const supabase = withSupabaseTracing(
    createServerClient(
      url,
      anonKey,
      {
        tracePropagation: SUPABASE_TRACE_PROPAGATION,
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value)
            );
            supabaseResponse = NextResponse.next({
              request,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options)
            );
          },
        },
        global: {
          // Middleware sits in front of every document/action request. Give
          // GoTrue a short verification window, then fall back to the locally
          // stored, sanity-checked session; route data still goes through RLS.
          // A 5s attempt plus retry exceeded the middleware execution budget and
          // caused blank pages across the entire authenticated app.
          fetch: (fetchUrl: RequestInfo | URL, options: RequestInit = {}) => {
            const signal = options.signal ?? AbortSignal.timeout(1_500);
            return fetch(fetchUrl, { ...options, signal });
          },
        },
      }
    )
  );

  // IMPORTANT: Avoid writing any logic between createServerClient and
  // supabase.auth.getClaims(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  // Verified locally: production signs tokens with ES256, so getClaims() checks
  // the signature against the cached public keys instead of calling the auth
  // server on every request (the per-IP rate limit behind the 2026-06-11
  // mass-logout). It refreshes an expired token, and falls back to the
  // transient-tolerant getUser path when the token can't be checked locally
  // (resilient-get-user.ts).
  const { user, degraded } = await getUserFromClaimsResilient(supabase, { retryTransient: false });
  const activeTeamCookie = request.cookies.get(ACTIVE_BASEBALL_TEAM_COOKIE)?.value ?? null;

  // ── Helm Bridge Layer 1: /admin gate ──────────────────────────────────────
  // Explicit native block (App Store 4.2.2/3.1.1) + Nick-only allowlist.
  // This is the cheap first filter — NEVER the sole gate (Next middleware has
  // had bypass CVEs). Layer 2 is requireSuperAdmin() in every server entry
  // point; Layer 3 is deny-by-default RLS via is_super_admin().
  // A degraded user (local-session fallback, signature NOT verified by the
  // auth server) must never satisfy the admin allowlist — availability
  // degradation is for the app surface, not /admin. Layers 2 (requireSuperAdmin)
  // and 3 (RLS) would hold anyway; this keeps Layer 1 strict too.
  const adminGate = evaluateAdminGate({
    pathname,
    isNative: isNativeUserAgent(request),
    userId: degraded ? null : (user?.id ?? null),
    allowlistRaw: process.env.SUPER_ADMIN_USER_IDS,
  });
  if (adminGate === 'block-native' || adminGate === 'redirect-dashboard') {
    return NextResponse.redirect(new URL('/golf/dashboard', request.url));
  }
  if (adminGate === 'redirect-login') {
    const url = request.nextUrl.clone();
    url.pathname = '/golf/login';
    url.searchParams.set('returnTo', pathname);
    return NextResponse.redirect(url);
  }
  // 'pass' and 'not-admin-path' fall through to the existing logic.

  // ── Signed-in user on a sign-in page: decide it HERE, before any HTML ─────
  //
  // This is the fix for the "login screen flashes then disappears" jitter.
  // `/golf/login` is a client component: it painted the scene, ran the brand
  // lockup's 0.6s entrance and the form card's 0.7s entrance, and only then did
  // an async `getUserResilient` resolve and `router.replace` the user away. The
  // session was knowable here, one hop earlier, for free — we already have
  // `user` in hand from the call above. Deciding it in the browser meant
  // rendering a screen we already knew was wrong, then visibly correcting it.
  //
  // `!degraded` is load-bearing. A degraded result is a LOCAL session whose
  // signature the auth server never verified (see resilient-get-user.ts). If
  // that session is in fact dead and we bounce it to the dashboard, the
  // dashboard's own gate bounces it straight back here — an infinite redirect
  // on exactly the page the user needs to recover. Unverified sessions keep
  // seeing the sign-in form, which is the safe failure.
  //
  // The `dest !== pathname` guard is belt-and-braces against the same loop:
  // never answer a request for X with a redirect to X.
  // The idle check is NOT optional here, and reordering cannot replace it:
  // `isPublicRoute` deliberately marks every (auth) route public, so the
  // idle-reauth gate below never runs on /login at all. An idle session
  // therefore reaches this point looking perfectly authenticated. Bounce it and
  // the dashboard's own gate bounces it right back — an infinite loop on the
  // page that exists to let them sign in again (#730). Two of the existing
  // idle-timeout tests catch precisely this.
  if (user && !degraded && isBounceWhenAuthedRoute(pathname, sport)) {
    const stillActive = !isIdleExpiredSession({
      user,
      sport,
      lastActivity: parseLastActivity(request.cookies.get(SESSION_IDLE_COOKIE)?.value),
      now: Date.now(),
      isNativeApp: isNativeUserAgent(request),
    });
    const dest = resolvePostAuthDestination({
      sport,
      returnTo: request.nextUrl.searchParams.get('returnTo'),
    });
    if (stillActive && dest !== pathname) {
      return NextResponse.redirect(new URL(dest, request.url));
    }
  }

  // Dashboard routes require full authentication (not onboarding routes)
  const isDashboardRoute = pathname.startsWith('/baseball/dashboard') ||
                           pathname.startsWith('/golf/dashboard') ||
                           pathname.startsWith('/lifting/dashboard');

  /**
   * The SPORT-SCOPED admin sub-apps. `evaluateAdminGate` above covers only
   * `/admin` and `/admin/*` (isAdminPath), so before this, an unauthenticated
   * request to `/golf/admin/crm` was SERVED — 200, no bounce — leaving the
   * route's own layout as the only gate. One expired session on 2026-07-20
   * therefore produced ten incident rows across four classes in four seconds:
   *
   *   23:58:03  error    client        An error occurred in the Server
   *                                    Components render …            (n=2)
   *   23:58:06  error    server_action Unauthorized                    (n=4)
   *   23:58:06  warning  rls_denial    select on crm_coaches
   *   23:58:06  error    client        unhandledrejection, same render error
   *
   * The render error is the layout's own `redirect('/golf/login')`: reproduced
   * locally, `src/app/golf/admin/loading.tsx` opens a Suspense boundary, so the
   * shell has already flushed by the time the layout's async auth check
   * resolves. An HTTP redirect is impossible after the flush, so React reports
   * "Switched to client rendering because the server rendering errored" — and
   * our error boundary files that as an incident. The four `Unauthorized`s and
   * the RLS denial are the client page (it is `'use client'`) then calling
   * server actions and Supabase with no session.
   *
   * Bouncing here fixes all four classes at once, because none of that code
   * runs. This is deliberately the `!user` check ONLY — NOT `evaluateAdminGate`,
   * whose SUPER_ADMIN_USER_IDS allowlist is a stricter policy than these
   * sub-apps use (`golf/admin` authorizes on `users.role === 'admin'`), so
   * routing them through it would lock out legitimate admins. Per-page
   * `requireAdmin`/`requireSuperAdmin` and RLS remain the real gates; this only
   * stops an ANONYMOUS request reaching a render that cannot succeed.
   */
  const isSportAdminRoute =
    pathname.startsWith('/golf/admin') || pathname.startsWith('/baseball/admin');

  const baseballPlayerSegment = pathname.split('/').filter(Boolean)[2];
  const isPrivateBaseballPlayerRoute =
    pathname.startsWith('/baseball/player/') &&
    baseballPlayerSegment !== undefined &&
    PRIVATE_BASEBALL_PLAYER_APP_SEGMENTS.has(baseballPlayerSegment);

  const isProtectedRoute =
    isDashboardRoute || isSportAdminRoute || isPrivateBaseballPlayerRoute;

  // ── Idle-timeout enforcement (work-session re-auth) ───────────────────────
  // A user who has been away longer than the idle window must sign in again,
  // rather than the session silently refreshing and auto-loading them back in.
  // The activity marker (sb_last_activity) is written by real user interaction
  // (client hook) and bootstrapped here on first sight; its long lifetime means
  // a genuine reopen after the window is always "present + stale". Absent/fresh
  // markers are treated as active so a brand-new login is never bounced.
  //
  // Scoped BROAD then narrowed: fires for authenticated requests on ANY sport
  // path (golf/baseball/lifting) or /admin — the single most powerful account
  // in the app must not be exempt from the platform's own idle-reauth policy
  // (see #730) — MINUS routes isPublicRoute() marks as genuinely public
  // (marketing roots, (auth) login/signup/reset/callback flows, and
  // BaseballHelm's (public) player/team/program/packet profile groups).
  // /api is still out.
  //
  // Do NOT narrow this to isDashboardRoute (that was the #872 fix-backlog
  // bug): BaseballHelm has a whole authenticated, non-dashboard surface —
  // most notably the (player-dashboard) route group
  // (/baseball/player/{today,practice,timeline,passport}, PLAYER_HOME) and
  // /baseball/admin/demo-sessions — that isDashboardRoute does not match but
  // very much requires a live session. isPublicRoute() is the only source of
  // truth for what's exempt; everything else in scope here stays gated.
  const isIdleGatedRoute = (Boolean(sport) || onAdminPath) && !isPublicRoute(pathname, sport);

  if (user && isIdleGatedRoute) {
    const lastActivity = parseLastActivity(request.cookies.get(SESSION_IDLE_COOKIE)?.value);
    const now = Date.now();

    // Demo-window selection and the stale-marker guard now live in
    // `isIdleExpiredSession` so the sign-in-page bounce above evaluates
    // idleness identically. Two call sites, one definition.
    if (isIdleExpiredSession({ user, sport, lastActivity, now, isNativeApp: isNativeUserAgent(request) })) {
      try {
        // Local scope: clear cookies without a GoTrue round-trip — middleware
        // must stay fast and must not depend on auth-server reachability.
        await supabase.auth.signOut({ scope: 'local' });
      } catch (signOutError) {
        // fall through — the explicit cookie clears below still sign them out
        const message = signOutError instanceof Error ? signOutError.message : String(signOutError);
        console.warn('[Middleware] idle-timeout signOut failed:', message);
        const key = process.env.INTERNAL_LOG_KEY;
        if (key) {
          fetch(new URL('/api/internal/log-auth-failure', request.url), {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-internal-log-key': key },
            body: JSON.stringify({
              message: `idle-timeout signOut failed: ${message}`.slice(0, 2000),
              pathname,
            }),
          }).catch(() => {});
        }
      }

      const loginUrl = request.nextUrl.clone();
      if (isDemoContextUser(user, sport)) {
        // A demo visitor never had a password — there is nothing for them to
        // "sign in again" with, so /login is a dead end. Route back to the
        // sport's own /demo gate (which re-enters the shared account) with a
        // friendly message instead (#918).
        loginUrl.pathname = `/${sport}/demo`;
        loginUrl.search = '';
        loginUrl.searchParams.set('message', 'demo_session_expired');
      } else {
        // /admin has no login route of its own — it reuses /golf/login (same as
        // evaluateAdminGate's 'redirect-login' decision above) with returnTo
        // bringing them back to /admin after signing in again.
        loginUrl.pathname = sport ? `/${sport}/login` : '/golf/login';
        loginUrl.search = '';
        loginUrl.searchParams.set('message', 'session_expired');
        // Already gated on isIdleGatedRoute via the enclosing `if` above, so
        // returnTo is always set here — send the user back to the exact page
        // they were bounced from once they re-authenticate.
        // On a GolfHelm dashboard page that includes the section or record it was on.
        loginUrl.searchParams.set(
          'returnTo',
          isGolfDashboardPath(pathname) ? golfReturnPath(pathname, request.nextUrl.searchParams) : pathname,
        );
      }

      const res = NextResponse.redirect(loginUrl);
      // Propagate any cookie removals signOut wrote onto supabaseResponse...
      supabaseResponse.cookies.getAll().forEach((cookie) => res.cookies.set(cookie));
      // ...and belt-and-suspenders: explicitly expire every Supabase auth cookie
      // seen on EITHER the incoming request OR the post-getUser()/signOut response
      // (a same-tick token refresh can re-chunk the session into new cookie names
      // that appear only on the response), plus the activity marker — so a stale
      // session can't survive the redirect.
      const authCookieNames = new Set<string>();
      const collectAuthCookie = (name: string) => {
        if (name.startsWith('sb-') && name.includes('-auth-token')) authCookieNames.add(name);
      };
      request.cookies.getAll().forEach((cookie) => collectAuthCookie(cookie.name));
      supabaseResponse.cookies.getAll().forEach((cookie) => collectAuthCookie(cookie.name));
      authCookieNames.forEach((name) => res.cookies.delete(name));
      res.cookies.delete(SESSION_IDLE_COOKIE);
      return res;
    }

    // Bootstrap the marker on first sight (fresh login). Do NOT refresh it when
    // present — activity is tracked by real interaction (client), not by every
    // server request, or background fetches would keep a session alive forever.
    if (lastActivity === null) {
      supabaseResponse.cookies.set(SESSION_IDLE_COOKIE, String(now), {
        path: '/',
        maxAge: SESSION_IDLE_COOKIE_MAX_AGE_S,
        sameSite: 'lax',
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
      });
    }
  }

  // Redirect to login if accessing protected route without auth
  // Always redirect unauthenticated users - client-side will handle auth state
  if (!user && isProtectedRoute) {
    const url = request.nextUrl.clone();
    // Redirect to the sport-specific login page
    if (sport === 'lifting') {
      url.pathname = '/lifting/login';
    } else {
      url.pathname = sport ? `/${sport}/login` : '/baseball/login';
    }
    if (isGolfDashboardPath(pathname)) {
      // The section or record the link opens on comes back too; the rest of its query is not left on the sign-in address.
      url.search = '';
      url.searchParams.set('returnTo', golfReturnPath(pathname, request.nextUrl.searchParams));
    } else {
      url.searchParams.set('returnTo', pathname);
    }
    return NextResponse.redirect(url);
  }

  // PMAC-11, ALL-C34: an old GolfHelm address that goes somewhere different for a coach and a player answers with a 307
  // here, before anything renders. Its layout redirect ran inside the dashboard's loading boundary, after the 200 had
  // started streaming, so the reader saw one page begin to draw and the browser load a second. Two indexed reads, and
  // only on these few addresses; a read that fails leaves the address to its layout.
  if (user && sport === 'golf' && isGolfOldAddress(pathname)) {
    const [coachRow, playerRow] = await Promise.all([
      supabase.from('golf_coaches').select('id, onboarding_completed').eq('user_id', user.id).maybeSingle(),
      supabase.from('golf_players').select('id, onboarding_completed').eq('user_id', user.id).maybeSingle(),
    ]);
    const role = coachRow.error || playerRow.error ? null : golfRedirectRole({ coach: coachRow.data, player: playerRow.data });
    const target = role ? golfOldAddress(pathname, request.nextUrl.searchParams, role) : null;
    if (target) {
      const res = NextResponse.redirect(new URL(target, request.url));
      supabaseResponse.cookies.getAll().forEach((cookie) => res.cookies.set(cookie));
      return res;
    }
  }

  // Check role-based authorization for authenticated users
  // PERF: Only run for baseball routes — golf/lifting handle auth in their own layouts.
  // This avoids an unnecessary baseball_coaches DB query on every golf/lifting request.
  if (user && isDashboardRoute && sport === 'baseball') {
    const authResult = await checkRouteAuthorization(
      supabase as unknown as SupabaseClient,
      user,
      pathname,
      activeTeamCookie,
      request.url,
    );
    if (!authResult.authorized && authResult.redirectTo) {
      return NextResponse.redirect(
        new URL(authResult.redirectTo, request.url)
      );
    }
  }

  // NOTE: We no longer redirect authenticated users from auth pages.
  // The login page will detect if user is already logged in and show
  // appropriate options (continue to dashboard or sign out).
  // This allows users to access /login to switch accounts if needed.

  // IMPORTANT: You *must* return the supabaseResponse object as it is. If you're
  // creating a new response object with NextResponse.next() make sure to:
  // 1. Pass the request in it, like so:
  //    const myNewResponse = NextResponse.next({ request })
  // 2. Copy over the cookies, like so:
  //    myNewResponse.cookies.setAll(supabaseResponse.cookies.getAll())
  // 3. Change the myNewResponse object to fit your needs, but avoid changing
  //    the cookies!
  // 4. Finally:
  //    return myNewResponse
  // If this is not done, you may be causing the browser and server to go out
  // of sync and terminate the user's session prematurely!

  return supabaseResponse;
}
