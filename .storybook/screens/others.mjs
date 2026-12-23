/**
 * Every other screen: the real page over the sample data, as each kind of person who can open it. A route with nothing
 * special needs no entry. A route with a [part] in its address must say here what fills it, or the check fails.
 *
 * `params` and `search` values may name sample data: '@table' is its first row's id, '@table.column' that column, and
 * '@table:word' the first row with that value in any column.
 */
const PLAYER = { params: { id: '@baseball_players' }, empty: false };
const coach = { viewers: ['baseball-coach'] };
const player = { viewers: ['baseball-player'] };
const visitor = { viewers: ['signed-out'] };
/** A page about one thing has no "no data yet" picture: without its row there is no page. */
const one = { empty: false };
/** Recruiting is switched off in src/lib/baseball/product-modules.ts. These pages still exist, so Storybook switches it on for them and says so in the story name. */
const recruiting = { off: 'Recruiting' };
const school = { program: 'high_school' };

export const others = {
  '/baseball/dashboard/activate': { ...player, ...recruiting, ...school, empty: false },
  '/baseball/dashboard/analytics': { ...player, ...recruiting, ...school },
  '/baseball/dashboard/camps': recruiting,
  // The page reloads its own data after every draw (useToast hands back a new function each time), so it never leaves its loading look.
  '/baseball/dashboard/camps/[id]': { ...recruiting, ...one, says: 'the page keeps reloading itself', params: { id: '@baseball_camps' } },
  '/baseball/dashboard/college-interest': recruiting,
  '/baseball/dashboard/colleges': { ...player, ...recruiting, ...school },
  '/baseball/dashboard/compare': { ...coach, ...recruiting },
  '/baseball/dashboard/comparisons': { ...coach, ...recruiting },
  '/baseball/dashboard/discover': { ...coach, ...recruiting },
  '/baseball/dashboard/journey': { ...player, ...recruiting, ...school },
  '/baseball/dashboard/pipeline': { ...coach, ...recruiting },
  '/baseball/dashboard/scout-packets': { ...coach, ...recruiting },
  '/baseball/dashboard/scouting': { ...coach, ...recruiting },
  '/baseball/dashboard/watchlist': { ...coach, ...recruiting },
  '/baseball/dashboard/teams': { ...coach, program: 'showcase' },
  '/baseball/dashboard/signals': coach,
  '/baseball/dashboard/stats/games': coach,
  '/baseball/dashboard/stats/games/create': coach,
  '/baseball/dashboard/profile': player,
  '/baseball/dashboard/postgame': coach,
  '/baseball/dashboard/settings/philosophy': coach,
  '/baseball/dashboard/settings/privacy': player,
  '/baseball/dashboard/events': { ...coach, program: 'showcase' },
  '/baseball/dashboard/organization': { ...coach, program: 'showcase' },
  '/baseball/dashboard/command-center': coach,
  '/baseball/dashboard/decision-room': coach,
  '/baseball/dashboard/import': coach,
  '/baseball/dashboard/lift': player,
  '/baseball/dashboard/performance': coach,
  '/baseball/dashboard/performance/builder': coach,
  '/baseball/dashboard/performance/groups': coach,
  '/baseball/dashboard/performance/live': coach,
  '/baseball/dashboard/performance/programs': coach,
  '/baseball/dashboard/practice': coach,
  '/baseball/dashboard/readiness': player,
  '/baseball/dashboard/settings/audit': coach,
  '/baseball/dashboard/settings/imports': coach,
  '/baseball/dashboard/settings/integrations': coach,
  '/baseball/dashboard/settings/recruiting-preferences': coach,
  '/baseball/dashboard/stats-center': coach,
  '/baseball/dashboard/stats/upload': { viewers: ['strength-coach'], lets: { can_manage_stats: true } },
  '/baseball/dashboard/dev-plans/[id]': { ...coach, ...one, params: { id: '@baseball_developmental_plans' } },
  '/baseball/dashboard/lift/[sessionId]': { ...player, ...one, params: { sessionId: '@helm_lifting_sessions' } },
  '/baseball/dashboard/messages/[id]': { ...one, params: { id: '@baseball_conversations' } },
  '/baseball/dashboard/performance/programs/[programId]': { ...coach, ...one, params: { programId: '@helm_lifting_programs' } },
  '/baseball/dashboard/players/[id]': { ...coach, ...PLAYER },
  '/baseball/dashboard/players/[id]/passport': { ...coach, ...PLAYER },
  '/baseball/dashboard/players/[id]/scout-packet': { ...coach, ...recruiting, ...PLAYER },
  '/baseball/dashboard/players/[id]/scout-packet/preview': { ...coach, ...recruiting, ...PLAYER },
  '/baseball/dashboard/players/[id]/stats': { ...coach, ...PLAYER },
  '/baseball/dashboard/stats/games/[gameId]': { ...coach, ...one, params: { gameId: '@baseball_games:completed' } },
  '/baseball/packet/[token]': { ...visitor, ...recruiting, ...one, params: { token: 'sample' } },
  '/baseball/player/[id]': { ...visitor, ...one, params: { id: '@baseball_players:high_school' } },
  '/baseball/program/[id]': { ...visitor, params: { id: '@organizations' } },
  '/baseball/team/[id]': { ...visitor, params: { id: '@baseball_teams' } },
  // Its totals come from eight database functions that Storybook doesn't answer, so the page shows its own notice.
  '/admin/golf': { ...one, says: 'totals need the real database' },
  '/baseball/player': { ...one, viewers: ['new-player'] },
  '/baseball/complete-signup': { ...one, viewers: ['newcomer'] },
  '/baseball/join/[code]': { ...one, ...player, params: { code: 'DEMOHS1' } },
  '/baseball/staff/join/[code]': { ...one, ...coach, params: { code: 'sample' } },
  // The strength coach's own screens: a player who opens one is sent elsewhere.
  '/lifting/dashboard': { viewers: ['strength-coach'] },
  '/lifting/dashboard/athletes': { viewers: ['strength-coach'] },
  '/lifting/dashboard/check-ins': { viewers: ['strength-coach'] },
  '/lifting/dashboard/command': { viewers: ['strength-coach'] },
  '/lifting/dashboard/exercises': { viewers: ['strength-coach'] },
  '/lifting/dashboard/groups': { viewers: ['strength-coach'] },
  '/lifting/dashboard/import': { viewers: ['strength-coach'] },
  '/lifting/dashboard/programs': { viewers: ['strength-coach'] },
  '/lifting/dashboard/readiness': { viewers: ['strength-coach'] },
  '/lifting/dashboard/sessions': { viewers: ['strength-coach'] },
  '/lifting/dashboard/sessions/live': { viewers: ['strength-coach'] },
  '/lifting/dashboard/settings': { viewers: ['strength-coach'] },
  '/lifting/dashboard/today': { viewers: ['strength-coach'] },
  '/lifting/dashboard/athletes/[athleteId]': { ...one, viewers: ['strength-coach'], params: { athleteId: '@helm_lifting_athletes' } },
  '/lifting/dashboard/lift/[sessionId]': { ...one, ...player, params: { sessionId: '@helm_lifting_sessions' } },
  '/lifting/dashboard/programs/[programId]': { ...one, viewers: ['strength-coach'], params: { programId: '@helm_lifting_programs' } },
  '/lifting/join/[token]': { ...one, ...player, params: { token: 'sample' } },
  '/admin/clubhouse/[page]': { ...one, params: { page: 'P002' } },
  '/admin/clubhouse/actions/[act]': { ...one, params: { act: '@action' } },
  '/admin/clubhouse/codes/[bridgeId]': { ...one, params: { bridgeId: '10690' } },
  '/admin/clubhouse/controls/[ctl]': { ...one, params: { ctl: '@control' } },
  '/admin/clubhouse/people/[userId]': { ...one, params: { userId: '@golf_coaches.user_id' } },
  '/admin/clubhouse/releases/[sha]': { ...one, params: { sha: 'a415120' } },
  '/admin/clubhouse/sessions/[id]': { ...one, params: { id: 'sample' } },
  '/admin/clubhouse/teams/[teamId]': { ...one, params: { teamId: '@golf_teams' } },
  '/admin/errors/[fingerprint]': { ...one, params: { fingerprint: 'sample' } },
  '/admin/spaces/people/[teamId]': { ...one, params: { teamId: '@golf_teams' } },
  '/admin/teams/[id]': { ...one, params: { id: '@golf_teams' } },
  '/admin/thread/[entity]/[id]': { ...one, params: { entity: 'team', id: '@golf_teams' } },
  '/admin/users/[id]': { ...one, params: { id: '@golf_coaches.user_id' } },
  '/admin/users/[id]/view-as': { ...one, viewingAs: true, params: { id: '@golf_coaches.user_id' } },
};

/** Screens that get no story, with the reason. The check prints them; an entry here is the only way past it. */
export const without = {};
