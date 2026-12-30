/**
 * Old GolfHelm addresses whose screen lives elsewhere, and where each one goes for a coach and for a player (ALL-C34).
 *
 * Their layouts have always answered (`redirectToClubhouse`, `src/clubhouse/routes/alias.ts`), but a layout runs inside
 * the dashboard's loading boundary: the 200 has already started streaming, so the reader saw one page begin to draw and
 * then the browser load a second one. The proxy answers these with a 307 before anything renders
 * (`src/lib/supabase/middleware.ts`); addresses that go to one place for both roles are `next.config.mjs` redirects. The
 * layouts keep their own redirects as the backstop, and `src/clubhouse/__tests__/old-addresses.test.ts` holds the two
 * to the same answer.
 *
 * Pure, so the proxy, the layouts and tests share one list. The query is the request's own, so a value is only ever
 * read by name and checked (`aliasId`, `aliasText`), never spliced in raw.
 */
import { onboardedGolfRole, type GolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { isUuid } from '@/lib/utils/uuid';

const BASE = '/golf/dashboard';
const ID = '([\\w-]{1,64})';

/** An id-shaped query value (uuid, slug), or null: never a raw value spliced into an address. */
export function aliasId(params: URLSearchParams, key: string): string | null {
  const v = params.get(key);
  return v && /^[\w-]{1,64}$/.test(v) ? v : null;
}

/**
 * A free-text query value (a question typed elsewhere), or null: trimmed, no control characters, at most `max` long. It
 * only ever goes back into an address through URLSearchParams, which encodes it; never spliced in raw.
 */
export function aliasText(params: URLSearchParams, key: string, max = 1000): string | null {
  const v = params.get(key)?.trim();
  // eslint-disable-next-line no-control-regex -- the point is to refuse control characters
  return v && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) ? v : null;
}

/**
 * Where a coach's old `/intelligence` address goes (swap audit §14 D6). `?view=chat` is Ask; `?player=` opens the board
 * on that player, as it always has; anything else is the board.
 */
export function intelligenceTarget(q: URLSearchParams, player: string | null): string {
  const next = new URLSearchParams();
  if (player) next.set('player', player);
  if (q.get('view') === 'chat') next.set('view', 'ask');
  const query = next.toString();
  return `${BASE}/coachhelm${query ? `?${query}` : ''}`;
}

/** A coach's old chat address: Ask, with the conversation (`?c=`) and the question (`?q=`) it carried. */
export function askTarget(q: URLSearchParams): string {
  const c = aliasId(q, 'c');
  const question = aliasText(q, 'q');
  return `${BASE}/coachhelm?${new URLSearchParams({ view: 'ask', ...(c ? { c } : {}), ...(question ? { q: question } : {}) })}`;
}

type Target = string | ((id: string, query: URLSearchParams) => string | null);
type Row = [address: RegExp, target: Target];

const at = (path: string) => new RegExp(`^${BASE}/${path}$`);

const COACH: readonly Row[] = [
  [at('team'), `${BASE}/settings?section=team`],
  [at('intelligence'), (_, q) => intelligenceTarget(q, aliasId(q, 'player'))],
  [at('coachhelm/chat'), (_, q) => askTarget(q)],
  [at(`coachhelm/qualifying/${ID}`), (id) => `${BASE}/qualifiers/${id}/selection`],
  [at(`roster/${ID}`), (id) => (isUuid(id) ? `${BASE}/stats?player=${id}` : null)],
  // A coach has no round or class of their own.
  [at('rounds/(?:new|recover)'), `${BASE}/rounds`],
  [at('classes'), BASE],
];

const PLAYER: readonly Row[] = [
  [at('(?:whats-new|live|recruiting)'), BASE],
  [at('team'), `${BASE}/settings?section=golf`],
  [at('(?:intelligence|coachhelm/chat)'), `${BASE}/coachhelm`],
  [at(`coachhelm/qualifying/${ID}`), (id) => `${BASE}/qualifiers/${id}`],
  [at(`roster/${ID}`), (id) => (isUuid(id) ? `${BASE}/roster` : null)],
  [at('qualifiers/new'), `${BASE}/qualifiers`],
  [at('tournaments/(?:history|new|compare|links)'), `${BASE}/tournaments`],
  // Practice's coach-only pages (PMAC-11): the drill library, a drill, groups, templates, the plan format, a print view.
  [at('practice/(?:drills|groups|templates|format|print)(?:/[^/]+)?'), `${BASE}/practice`],
  // The plan builder: a player gets the plan itself.
  [at(`practice/plan/${ID}/edit`), (id) => `${BASE}/practice/plan/${id}`],
];

const LISTS: Readonly<Record<GolfDashboardRole, readonly Row[]>> = { coach: COACH, player: PLAYER };

const trimmed = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname);

/** Where `role` belongs when they open `pathname` (any trailing slash ignored), or null when the address is theirs. */
export function golfOldAddress(pathname: string, query: URLSearchParams, role: GolfDashboardRole): string | null {
  const path = trimmed(pathname);
  for (const [address, target] of LISTS[role]) {
    const match = address.exec(path);
    if (match) return typeof target === 'string' ? target : target(match[1] ?? '', query);
  }
  return null;
}

/** Whether an address moved for either role, so the proxy reads who is asking only on these few. */
export function isGolfOldAddress(pathname: string): boolean {
  const path = trimmed(pathname);
  return [...COACH, ...PLAYER].some(([address]) => address.test(path));
}

interface ProfileLike {
  onboarding_completed?: boolean | null;
}

/**
 * The role the proxy may act on: the one profile there is, or with both, the one the onboarding flags declare (the
 * dashboard's own rule, `golf-dashboard-role.ts`). Null leaves the address to its layout, which can read more.
 */
export function golfRedirectRole(profiles: { coach: ProfileLike | null | undefined; player: ProfileLike | null | undefined }): GolfDashboardRole | null {
  const { coach, player } = profiles;
  if (coach && player) return onboardedGolfRole(coach, player);
  if (coach) return 'coach';
  return player ? 'player' : null;
}
