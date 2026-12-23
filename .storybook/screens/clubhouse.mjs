/**
 * Clubhouse screens by route. Each row names a screen of the app's own preview page (src/app/clubhouse-preview), which
 * draws the real components over its fixtures; its states come from that page's doc comment, so a state added there gets a
 * story by itself. `views` adds the tabs and sheets the comment lists apart. `player` says who is looking: true, or the
 * states that are the player's own.
 */
const D = '/golf/dashboard';
const HELM = `${D}/coachhelm`;
const PRACTICE = `${D}/practice`;
const tabs = (key, values, more = {}) => values.map((v) => ({ name: `${key} ${v}`, query: { [key]: v, ...more } }));

export const preview = [
  { route: D, screen: 'home', views: [...tabs('plan', ['none', 'open', 'draft', 'published', 'updated', 'done', 'failed', 'unavailable']), ...tabs('live', ['busy', 'one', 'many', 'finished', 'event', 'failed']), { name: 'notifications empty', query: { bell: 'empty' } }, { name: 'notifications failed', query: { bell: 'failed' } }, { name: 'two teams', query: { teams: '2' } }] },
  { route: D, screen: 'home-player', player: true, views: [...tabs('live', ['practice', 'qualifier', 'stale', 'none']), { name: 'round in progress', query: { round: '1' } }] },
  { route: `${D}/team-hub`, screen: 'hub', views: tabs('tab', ['ann', 'travel', 'docs', 'tasks']) },
  { route: `${D}/team-hub`, screen: 'hub-player', player: true, views: tabs('tab', ['ann', 'travel', 'docs', 'tasks']) },
  { route: `${D}/rounds`, screen: 'team-rounds' },
  { route: `${D}/rounds`, screen: 'rounds', player: true },
  { route: `${D}/rounds/[id]`, screen: 'round', player: ['', 'noshots', 'noholes', 'total', 'holebyhole', 'nosg', 'failed', 'notfound', 'loading'] },
  { route: `${D}/rounds/new`, screen: 'setup', label: 'set up', player: true },
  { route: `${D}/rounds/new`, screen: 'track', label: 'shot tracking', player: true },
  { route: `${D}/classes`, screen: 'classes', player: true },
  { route: `${D}/live`, screen: 'live' },
  { route: `${D}/whats-new`, screen: 'whats-new', states: ['loading', 'empty', 'failed', 'truncated', 'partial', 'noteam'] },
  { route: `${D}/roster`, screen: 'roster' },
  { route: `${D}/roster`, screen: 'roster-player', player: true },
  { route: `${D}/stats`, screen: 'stats' },
  { route: `${D}/stats`, screen: 'player', label: 'one player', player: ['self', 'denied-self'] },
  { route: `${D}/calendar`, screen: 'calendar', views: [...tabs('view', ['day', 'month', 'agenda']), { name: 'event open', query: { event: 'e3' } }, { name: 'new event', query: { new: '1' } }] },
  { route: `${D}/calendar`, screen: 'calendar-player', player: true, views: tabs('view', ['day', 'month', 'agenda']) },
  { route: `${D}/messages`, screen: 'messages' },
  { route: `${D}/messages`, screen: 'messages-player', player: true },
  { route: `${D}/settings`, screen: 'settings', player: ['player', 'noteam'], views: tabs('section', ['team', 'golf']) },
  { route: `${D}/settings/coaching-intelligence`, screen: 'settings', only: [{ name: 'CoachHelm section', query: { section: 'coachhelm' } }] },
  { route: `${D}/settings/notifications`, screen: 'settings', only: [{ name: 'notifications section', query: { section: 'notifications' } }] },
  { route: `${D}/qualifiers`, screen: 'qualifiers' },
  { route: `${D}/qualifiers`, screen: 'qualifiers-player', player: true },
  { route: `${D}/qualifiers/[id]`, screen: 'qualifier', views: tabs('q', ['live', 'upcoming', 'selected', 'completed', 'spring']) },
  { route: `${D}/qualifiers/[id]`, screen: 'qualifier-player', player: true, views: tabs('q', ['live', 'upcoming', 'selected', 'completed', 'spring']) },
  { route: `${D}/qualifiers/new`, screen: 'qualifier-new' },
  { route: `${D}/qualifiers/[id]/edit`, screen: 'qualifier-edit', drop: ['coachonly'] },
  { route: `${D}/qualifiers/[id]/selection`, screen: 'qualifier-selection', views: tabs('q', ['standings', 'picking', 'picked', 'selected']) },
  { route: `${D}/recruiting`, screen: 'recruiting' },
  { route: HELM, screen: 'coachhelm-team', label: 'team board', views: [...tabs('open', ['read', 'player', 'story', 'course']), { name: 'every read', query: { all: '1' } }] },
  { route: HELM, screen: 'coachhelm-player', label: 'your week', player: true },
  { route: HELM, screen: 'coachhelm-ask', label: 'Ask', states: ['digest', 'homepulse', 'homequiet', 'homegaps', 'norounds', 'noroster', 'history', 'historyempty', 'historyfailed', 'error', 'threadfailed', 'unavailable', 'offline', 'pulsefailed', 'failed', 'loading'] },
  { route: HELM, screen: 'coachhelm-read', label: 'one read', query: { view: 'coach' } },
  { route: HELM, screen: 'coachhelm-read', label: 'one read', query: { view: 'player' }, player: true },
  { route: HELM, screen: 'coachhelm-player-file', label: 'player file' },
  { route: HELM, screen: 'coachhelm-views', label: 'standing', query: { view: 'standing' }, line: 'view=standing', player: true },
  { route: HELM, screen: 'coachhelm-views', label: 'deep dive', query: { view: 'deep-dive' }, line: 'view=deep-dive', player: true },
  { route: HELM, screen: 'coachhelm-coach-player', label: 'player deep dive', query: { view: 'deep-dive' } },
  { route: HELM, screen: 'coachhelm-coach-player', label: 'player standing', query: { view: 'standing' }, states: [] },
  { route: HELM, screen: 'coachhelm-track', label: 'track record' },
  { route: HELM, screen: 'coachhelm-brief', label: 'Monday brief' },
  { route: PRACTICE, screen: 'coachhelm-practice-home', player: ['player', 'player-empty'] },
  { route: PRACTICE, screen: 'coachhelm-practice-followup', label: 'follow up', only: [{ name: 'home', query: { state: 'home' } }, { name: 'home done', query: { state: 'home-done' } }] },
  { route: `${PRACTICE}/drills`, screen: 'coachhelm-practice-library', query: { tab: 'drills' } },
  { route: `${PRACTICE}/drills/[drillId]`, screen: 'coachhelm-practice-library', query: { tab: 'drill' }, states: ['failed', 'off'] },
  { route: `${PRACTICE}/groups`, screen: 'coachhelm-practice-library', query: { tab: 'groups' }, states: ['empty', 'failed', 'off'] },
  { route: `${PRACTICE}/templates`, screen: 'coachhelm-practice-library', query: { tab: 'templates' }, states: ['empty', 'failed', 'off'] },
  { route: `${PRACTICE}/format`, screen: 'coachhelm-practice-format' },
  { route: `${PRACTICE}/insights`, screen: 'coachhelm-practice-insights' },
  { route: `${PRACTICE}/plan/[planId]`, screen: 'coachhelm-practice-plan', label: 'plan' },
  { route: `${PRACTICE}/plan/[planId]`, screen: 'coachhelm-practice-run', label: 'run' },
  { route: `${PRACTICE}/plan/[planId]`, screen: 'coachhelm-practice-player', label: 'plan', player: true },
  { route: `${PRACTICE}/plan/[planId]`, screen: 'coachhelm-practice-followup', label: 'follow up', drop: ['home', 'home-done'] },
  { route: `${PRACTICE}/plan/[planId]/edit`, screen: 'coachhelm-practice-builder' },
  { route: `${PRACTICE}/print/[planId]`, screen: 'coachhelm-practice-print' },
  { route: `${D}/tournaments`, screen: 'tournaments' },
  { route: `${D}/tournaments`, screen: 'tournament-player', player: true },
  { route: `${D}/tournaments/[id]`, screen: 'tournament-desk', views: tabs('tab', ['live', 'counted', 'holes', 'compare', 'review']) },
  { route: `${D}/tournaments/[id]`, screen: 'tournament-player', player: true, states: [] },
  { route: `${D}/tournaments/[id]/edit`, screen: 'tournament-form', only: [{ name: 'edit', query: { view: 'edit' } }] },
  { route: `${D}/tournaments/[id]/lineup`, screen: 'tournament-lineup' },
  { route: `${D}/tournaments/[id]/live`, screen: 'tournament-live' },
  { route: `${D}/tournaments/compare`, screen: 'tournament-compare' },
  { route: `${D}/tournaments/history`, screen: 'tournament-history' },
  { route: `${D}/tournaments/links`, screen: 'tournament-links' },
  { route: `${D}/tournaments/new`, screen: 'tournament-form' },
];

/** The preview page's other pages: sign in, joining and onboarding, each with its own query. */
const auth = (route, screen, who, states = [], key = 'state', more = {}) => ({ route, page: 'auth', viewerName: who, query: { screen, ...more }, only: [{ name: 'as it opens', query: {} }, ...states.map((s) => ({ name: s, query: { [key]: s } }))] });
const onboard = (route, who, steps, more = {}) => ({ route, page: 'onboard', viewerName: who, query: more, only: steps.map((s) => ({ name: s, query: { step: s } })) });

export const signIn = [
  auth('/golf/login', 'signin', 'Visitor', ['empty', 'creds', 'unverified', 'rate', 'network', 'stale'], 'fail'),
  { route: '/golf/login', page: 'auth', viewerName: 'Visitor', query: { screen: 'signin', view: 'forgot' }, only: [{ name: 'forgot password', query: {} }] },
  auth('/golf/welcome', 'welcome', 'Coach and player', ['coach', 'player', 'caughtup', 'first', 'failed', 'noname']),
  auth('/golf/reset-password', 'reset', 'Visitor', ['checking', 'form', 'expired', 'sent', 'saved']),
  auth('/golf/join', 'join', 'Visitor', ['empty', 'partial', 'full', 'long', 'problem']),
  auth('/golf/join/[code]', 'joinconfirm', 'Visitor', ['confirm', 'joined', 'already', 'invalid', 'another', 'refused', 'long']),
  auth('/golf/staff/join/[token]', 'staff', 'Visitor', ['accept', 'create', 'problem', 'weak', 'wrong', 'failed', 'joined', 'expired', 'invalid', 'admin']),
  auth('/golf/coach/pending', 'pending', 'Coach', ['waiting', 'checked', 'noname', 'signoutfail']),
  auth('/golf/demo', 'demo', 'Visitor', ['form', 'invite', 'expired', 'problem', 'refused', 'signedin', 'checking']),
  onboard('/golf/signup', 'Visitor', ['intro', 'code', 'name', 'grad', 'account', 'rwho', 'rdetails', 'sent', 'staffdone']),
  onboard('/golf/player', 'Player', ['game', 'photo', 'done']),
  onboard('/golf/coach', 'Coach', ['cprogram', 'cprofile', 'cdone']),
];

/** Clubhouse pages the preview has no screen for: the real page over the sample team. */
export const real = {
  '/golf/forgot-password': { viewers: ['golf-coach'], empty: false },
  [`${D}/calendar/hours`]: { viewers: ['golf-coach', 'golf-player'] },
  [`${D}/rounds/course/[key]`]: { viewers: ['golf-player'], params: { key: '@course' } },
  [`${D}/rounds/continue/[id]`]: { viewers: ['golf-player'], params: { id: '@golf_rounds:in_progress' } },
  [`${D}/rounds/recover`]: { viewers: ['golf-player'] },
};
