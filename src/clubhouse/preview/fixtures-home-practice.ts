import type { ChPlayerPracticeHome, ChPracticeHome, ChPracticeLoad, ChPracticeState, ChPracticeTile, ChPracticeUpNext } from '../data/practice-home-shape';
import type { PlayerStop } from '../screens/coachhelm/plan/player/PlayerPractice';

/**
 * RD-002: the practice read Home's Today's plan draws, for the preview. `&plan=` picks the state (call: every state is one
 * a loader can return). Today is Wednesday 14 October 2026, the day the other Home previews are fixed to (PREVIEW_HOME_NOW,
 * 2:40 PM in New York), so a 3:30 PM practice is 50 minutes away: the countdown the design page shows.
 */
export const HOME_PLAN_STATES = ['none', 'open', 'draft', 'published', 'updated', 'done', 'failed', 'unavailable'] as const;
export type HomePlanState = (typeof HOME_PLAN_STATES)[number];
export const parseHomePlan = (plan: string | undefined): HomePlanState => ((HOME_PLAN_STATES as readonly string[]).includes(plan ?? '') ? (plan as HomePlanState) : 'published');

const ZONE = 'America/New_York';
const PLAN = '/golf/dashboard/practice/plan/p-today';
const START = Date.parse('2026-10-14T19:30:00Z');
const MIN = 60_000;

/** The week of the preview's today (Wed 14 Oct), Monday first; only today's tile carries what the card reads. */
function week(items: ChPracticeTile['items']): ChPracticeTile[] {
  const days: Array<[string, string, string]> = [['2026-10-12', 'Mon', '12'], ['2026-10-13', 'Tue', '13'], ['2026-10-14', 'Wed', '14'], ['2026-10-15', 'Thu', '15'], ['2026-10-16', 'Fri', '16'], ['2026-10-17', 'Sat', '17'], ['2026-10-18', 'Sun', '18']];
  return days.map(([key, day, date]) => ({ key, day, date, today: key === '2026-10-14', items: key === '2026-10-14' ? items : [] }));
}

/** The coach's blocks: a putting rotation of three stations, the short game, then a cool-down. */
const ROWS: ChPracticeUpNext['rows'] = [
  { time: '3:30', title: 'Putting rotation', place: 'Practice green', min: 60 },
  { time: '4:30', title: 'Chip to the circle', place: 'Chipping green', min: 13 },
  { time: '4:43', title: 'Cool-down', place: 'Range', min: 7 },
];

const STATE_OF: Record<string, ChPracticeState> = { draft: 'Draft', published: 'Published', updated: 'Edits not published', done: 'Done' };

function coach(plan: HomePlanState): ChPracticeLoad<ChPracticeHome> {
  if (plan === 'failed') return { status: 'failed' };
  if (plan === 'unavailable') return { status: 'unavailable' };
  const state = STATE_OF[plan];
  const noPlan = plan === 'open';
  const href = state === 'Draft' ? `${PLAN}/edit` : PLAN;
  const items: ChPracticeTile['items'] = plan === 'none' ? [] : [{ time: '3:30 PM', state: noPlan ? 'No plan' : state!, href: noPlan ? null : href, eventId: noPlan ? 'e-today' : null }];
  const row = { id: 'p-today', day: 'Wed, Oct 14', title: 'Short-game block', time: '3:30 to 4:50 PM', line: '3:30 Putting rotation · 4:30 Chip to the circle', state: state ?? ('Published' as ChPracticeState), href };
  const upNext: ChPracticeUpNext | null =
    plan === 'none' || plan === 'done'
      ? null
      : {
          title: 'Short-game block',
          when: 'Wed, Oct 14 · 3:30 to 4:50 PM · Practice green',
          rows: noPlan ? [] : ROWS,
          from: '3:30 PM',
          to: noPlan ? undefined : '4:50 PM',
          state: noPlan ? undefined : state,
          planHref: noPlan || state === 'Draft' ? null : PLAN,
          editHref: noPlan ? null : `${PLAN}/edit`,
          eventId: noPlan ? 'e-today' : null,
        };
  return {
    status: 'ready',
    data: {
      teamName: 'Demo University Golf',
      week: week(items),
      weekLine: plan === 'none' ? null : '1 h 20 of practice this week',
      upNext,
      drafts: state === 'Draft' ? [row] : [],
      published: state === 'Published' || state === 'Edits not published' ? [row] : [],
      past: state === 'Done' ? [row] : [],
      open: noPlan ? [{ id: 'e-today', label: 'Wednesday, Oct 14', detail: '3:30 to 4:50 PM · Practice green', title: 'Short-game block', place: 'Practice green', allDay: false, minutes: 80, date: '2026-10-14', clock: '15:30' }] : [],
      copies: [],
      roster: [],
      firstRun: false,
      zone: ZONE,
    },
  };
}

/** A player's group's stops for the day: the three stations are their own blocks, as the player's plan page draws them. */
const STOPS: PlayerStop[] = [
  { time: '3:30', startsAt: START, endsAt: START + 20 * MIN, place: 'Green, back', line: 'Lag ladder', next: true },
  { time: '3:50', startsAt: START + 20 * MIN, endsAt: START + 40 * MIN, place: 'Chipping green', line: 'Up and down' },
  { time: '4:10', startsAt: START + 40 * MIN, endsAt: START + 60 * MIN, place: 'Green, front', line: 'Clock drill' },
  { time: '4:30', startsAt: START + 60 * MIN, endsAt: START + 73 * MIN, place: 'Chipping green', line: 'Chip to the circle' },
  { time: '4:43', startsAt: START + 73 * MIN, endsAt: START + 80 * MIN, place: 'Range', line: 'Cool-down' },
];

function player(plan: HomePlanState): ChPracticeLoad<ChPlayerPracticeHome> {
  if (plan === 'failed') return { status: 'failed' };
  if (plan === 'unavailable') return { status: 'unavailable' };
  // A player reads live plans only: a coach's draft or "no plan" is, to them, a practice today with nothing posted yet.
  const posted = plan === 'published' || plan === 'updated';
  const items: ChPracticeTile['items'] = plan === 'none' ? [] : [{ time: '3:30 PM', state: plan === 'done' ? 'Done' : posted ? 'Published' : 'No plan', href: posted || plan === 'done' ? PLAN : null, eventId: null, hasPlan: posted || plan === 'done', title: 'Short-game block', place: 'Practice green' }];
  const unposted = plan === 'draft' || plan === 'open';
  return {
    status: 'ready',
    data: {
      next: posted
        ? { planHref: PLAN, planId: 'p-today', zone: ZONE, title: 'Short-game block', when: '3:30 to 4:50 PM · Practice green', context: 'Today', group: { name: 'Putting rotation', me: 'Jonah', mates: ['Eli', 'Owen'] }, stops: STOPS }
        : null,
      week: week(items),
      waiting: unposted ? { id: 'e-today', title: 'Short-game block', day: 'Wednesday', date: 'Wed, Oct 14', time: '3:30 to 4:50 PM', place: 'Practice green' } : null,
      upcoming: [],
      past: plan === 'done' ? [{ id: 'p-today', day: 'Wed, Oct 14', title: 'Short-game block', time: '3:30 to 4:50 PM', line: '', state: 'Done', href: PLAN }] : [],
    },
  };
}

/** `&plan=` for the coach's Home preview. */
export const previewHomePractice = (plan: string | undefined) => coach(parseHomePlan(plan));
/** `&plan=` for the player's Home preview. */
export const previewPlayerHomePractice = (plan: string | undefined) => player(parseHomePlan(plan));
/** The instant the preview's clock reads: 2:40 PM on the 14th, as PREVIEW_HOME_NOW. */
export const HOME_PLAN_NOW = Date.parse('2026-10-14T18:40:00Z');
