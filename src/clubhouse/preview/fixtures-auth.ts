import type { ChArrival } from '../data/arrival-shape';
import type { ChWelcome } from '../data/welcome-shape';
import { failureFor, type SignInFailure } from '../screens/auth/sign-in-state';
import { CREDENTIALS_MESSAGE, NETWORK_MESSAGE, RATE_LIMIT_MESSAGE, STALE_BUNDLE_MESSAGE, UNVERIFIED_MESSAGE } from '@/lib/auth/golf-sign-in-logic';

/**
 * Sample data for /clubhouse-preview/auth: the design's own people and the
 * states its boards draw (design/handoff/auth/screenshots). The date is held
 * still (Wednesday 14 October 2026, 10:00 local) so every screenshot reads the same, and the same day as the other
 * previews (`PREVIEW_HOME_NOW`): held in 2025 the welcome said "Tuesday 14 October" beside Home's "Wednesday".
 */
export const PREVIEW_AUTH_NOW = new Date(2026, 9, 14, 10, 0, 0);
const lastSunday = new Date(2026, 9, 11, 21, 12, 0).toISOString();
const lastSundayLate = new Date(2026, 9, 11, 22, 40, 0).toISOString();

const base = { isAdmin: false, clubhouseDashboard: true } as const;

export const PREVIEW_WELCOME_COACH: ChWelcome = {
  ...base,
  name: { status: 'named', display: 'Coach Reyes' },
  lastSeenAt: lastSunday,
  news: {
    first: false,
    failed: false,
    items: [
      { id: 'n1', category: 'messages', title: '4 new messages', body: 'Sofia, Eli and 2 others', href: '/golf/dashboard/messages' },
      { id: 'n2', category: 'announcements', title: 'Jonah posted a round', body: '74 · +2 · Pine Needles', href: '/golf/dashboard/rounds' },
      { id: 'n3', category: 'events', title: '5 of 6 RSVPs for Pinehurst', body: 'Eli hasn’t replied yet', href: '/golf/dashboard/calendar' },
    ],
  },
};

export const PREVIEW_WELCOME_PLAYER: ChWelcome = {
  ...base,
  name: { status: 'named', display: 'Theo' },
  lastSeenAt: lastSundayLate,
  news: {
    first: false,
    failed: false,
    items: [
      { id: 'p1', category: 'announcements', title: 'Coach Reyes posted pairings', body: 'Pinehurst qualifier · off at 8:42', href: '/golf/dashboard/calendar' },
      { id: 'p2', category: 'coachhelm', title: 'New drill assigned', body: 'Lag putting from 30 feet', href: '/golf/dashboard/practice' },
      { id: 'p3', category: 'messages', title: '2 team messages', body: 'Ava and Sofia', href: '/golf/dashboard/messages' },
    ],
  },
};

export const PREVIEW_WELCOME_CAUGHT_UP: ChWelcome = { ...PREVIEW_WELCOME_COACH, news: { first: false, failed: false, items: [] } };
export const PREVIEW_WELCOME_FIRST: ChWelcome = { ...PREVIEW_WELCOME_COACH, lastSeenAt: null, news: { first: true, failed: false, items: [] } };
export const PREVIEW_WELCOME_FAILED: ChWelcome = { ...PREVIEW_WELCOME_COACH, news: { first: false, failed: true, items: [] } };
/** The name lookup failed: the greeting stands alone. */
export const PREVIEW_WELCOME_NO_NAME: ChWelcome = { ...PREVIEW_WELCOME_CAUGHT_UP, name: { status: 'anonymous' } };

const nextEvent = { status: 'event', id: 'e1', title: 'Short game at Pine Needles', kind: 'Practice', date: '2026-10-15', when: 'Tomorrow', time: '3:30 PM', place: 'Practice green', reply: null, href: '/golf/dashboard/calendar?date=2026-10-15&event=e1' } as const;
/** Beside the greeting: the next event, and a coach's last seven days or a player's last round. */
export const PREVIEW_ARRIVAL_COACH: ChArrival = {
  role: 'coach',
  next: nextEvent,
  week: { status: 'week', rounds: 9, posted: 5, roster: 8, href: '/golf/dashboard/rounds', days: [['2026-10-08', 'T', 1], ['2026-10-09', 'F', 0], ['2026-10-10', 'S', 3], ['2026-10-11', 'S', 4], ['2026-10-12', 'M', 0], ['2026-10-13', 'T', 1], ['2026-10-14', 'W', 0]].map(([date, letter, rounds], i) => ({ date: String(date), letter: String(letter), rounds: Number(rounds), today: i === 6 })) },
};
export const PREVIEW_ARRIVAL_PLAYER: ChArrival = { role: 'player', next: { ...nextEvent, title: 'Pinehurst qualifier', kind: 'Qualifier', date: '2026-10-17', when: 'Saturday', time: '8:42 AM', place: 'Pinehurst No. 2', reply: 'needed' }, round: { status: 'round', href: '/golf/dashboard/rounds/r1', score: 74, toPar: 2, holes: 18, course: 'Pine Needles', day: 'Sun, Oct 11', change: -3 } };
export const PREVIEW_ARRIVAL_EMPTY: ChArrival = { role: 'coach', next: { status: 'none' }, week: { status: 'week', rounds: 0, posted: 0, roster: 0, href: '/golf/dashboard/rounds', days: [] } };
export const PREVIEW_ARRIVAL_FAILED: ChArrival = { role: 'player', next: { status: 'failed' }, round: { status: 'failed' } };

/** The sign-in failures the design draws, each as the screen would show it. */
export const PREVIEW_FAILURES: Record<string, SignInFailure> = {
  empty: { message: 'Enter your email and password to sign in.', tone: 'danger', haptic: 'warning', field: 'email', code: 'CH-15101' },
  creds: failureFor(CREDENTIALS_MESSAGE),
  unverified: failureFor(UNVERIFIED_MESSAGE),
  rate: failureFor(RATE_LIMIT_MESSAGE),
  network: failureFor(NETWORK_MESSAGE),
  stale: failureFor(STALE_BUNDLE_MESSAGE),
};
