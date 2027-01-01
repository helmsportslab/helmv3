import { PHILOSOPHY_DEFAULTS } from '@/lib/coachhelm/constants';
import type { CoachPhilosophy } from '@/lib/coachhelm/types';
import type { ChSettingsFacts } from '../screens/settings/facts';
import type { ChPendingCoach, ChSettingsData, ChStaffMember } from '../screens/settings/model';

/** Settings sample data (the handoff's people), shared by the preview and the Settings tests. */
const phil = {
  ...(PHILOSOPHY_DEFAULTS as unknown as CoachPhilosophy),
  id: 'ph1',
  coachId: 'maya',
  alertScoringDecline: true,
  alertStatRegression: true,
  alertTournamentPressure: true,
  alertPlateau: false,
  alertBubblePlayer: true,
  alertSurgePlayer: true,
  alertStreaks: true,
  alertRecurringWeakness: true,
  alertClosingHoles: false,
  alertPar3Issues: false,
  showStrokesGained: true,
  showAdvancedStats: true,
  insightVerbosity: 'detailed' as const,
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

const ok = <T,>(value: T) => ({ value, error: false as const });

/** Team, coach: the staff the preview and the tests share (the viewer, `maya`, is the head coach). */
export const PREVIEW_STAFF: ChStaffMember[] = [
  { coachId: 'maya', fullName: 'Maya Reyes', title: 'Head Coach', role: 'head_coach' },
  { coachId: 'dan', fullName: 'Dan Whitfield', title: 'Director of Golf', role: 'assistant_coach' },
];
/** The same team seen by an assistant: the viewer is `maya` again, no longer the head. */
export const PREVIEW_STAFF_AS_ASSISTANT: ChStaffMember[] = [
  { coachId: 'ines', fullName: 'Ines Cho', title: null, role: 'head_coach' },
  { coachId: 'maya', fullName: 'Maya Reyes', title: null, role: 'assistant_coach' },
];
export const PREVIEW_PENDING_COACHES: ChPendingCoach[] = [{ coachId: 'avery', fullName: 'Avery Lee', email: 'avery@unc.edu' }];
export const failedRead = { value: null, error: true as const };

const DELIVERY = {
  email_messages: true,
  email_event_reminders: true,
  email_announcements: true,
  email_task_reminders: true,
  email_coachhelm: true,
  push_messages: true,
  push_events: false,
  push_announcements: true,
  push_task_reminders: true,
  push_coachhelm: false,
  quiet_mode: false,
};

// When the preview's page was "read": the facts below are counted from it.
const READ_AT = Date.parse('2027-01-04T15:00:00Z');
const ago = (days: number) => new Date(READ_AT - days * 86_400_000).toISOString();
/** A player's rounds as days ago, `n` of them about `gap` days apart. */
const played = (n: number, gap: number) => Array.from({ length: n }, (_, i) => 2 + i * gap);
const shared = {
  at: READ_AT,
  phones: ok([{ id: 'ph1', name: 'iPhone 17 Pro', lastPushAt: ago(1) }, { id: 'ph2', name: 'iPad Air', lastPushAt: null }]),
};

export const COACH_FACTS: ChSettingsFacts = {
  ...shared,
  account: { since: '2025-08-14T12:00:00Z', confirmed: true, lastSignIn: ago(3) },
  inbox: ok({ total: 47, kinds: [{ id: 'messages', weeks: [5, 3, 8, 6] }, { id: 'events', weeks: [2, 4, 3, 5] }, { id: 'coachhelm', weeks: [1, 2, 2, 3] }, { id: 'pipeline', weeks: [0, 1, 0, 2] }] }),
  next: ok({ id: 'ev1', title: 'Team practice', start: '2027-01-05T20:30:00Z', allDay: false }),
  roster: ok({ players: 9, latest: { name: 'Theo Lindqvist', at: ago(6) } }),
  reminder: ok({ id: 'ev1', title: 'Team practice', start: '2027-01-05T20:30:00Z', allDay: false, reminded: 8, waiting: 3 }),
  rounds: ok({
    engineMin: 4,
    runsOn: null,
    players: [
      { id: 'jonah', name: 'Jonah Okafor', days: played(14, 6) },
      { id: 'p2', name: 'Eli Marsh', days: played(11, 7) },
      { id: 'p3', name: 'Ravi Menon', days: played(9, 8) },
      { id: 'p4', name: 'Cole Haddad', days: played(8, 9) },
      { id: 'p5', name: 'Marcus Webb', days: played(6, 11) },
      { id: 'p6', name: 'Sam Ortiz', days: played(5, 12) },
      { id: 'p7', name: 'Theo Lindqvist', days: played(3, 4) },
      { id: 'p8', name: 'Ben Carlisle', days: played(1, 1) },
      { id: 'p9', name: 'Noah Pike', days: [] },
    ],
  }),
  setUp: ok({ term: true, course: false }),
};
export const PLAYER_FACTS: ChSettingsFacts = {
  ...shared,
  account: { since: '2026-08-20T12:00:00Z', confirmed: true, lastSignIn: ago(0) },
  inbox: ok({ total: 31, kinds: [{ id: 'messages', weeks: [4, 2, 6, 3] }, { id: 'coachhelm', weeks: [2, 1, 3, 2] }, { id: 'events', weeks: [1, 2, 1, 2] }, { id: 'tasks', weeks: [0, 1, 0, 1] }] }),
  next: ok({ id: 'ev1', title: 'Team practice', start: '2027-01-05T20:30:00Z', allDay: false }),
};

export function coachData(): ChSettingsData {
  return {
    role: 'coach',
    userId: 'u-maya',
    email: 'maya.reyes@unc.edu',
    coachId: 'maya',
    playerId: null,
    teamId: 'preview-team',
    teamName: 'Varsity',
    facts: COACH_FACTS,
    seasonLabel: '2026–27',
    profile: ok({ firstName: 'Maya', lastName: 'Reyes', fullName: 'Maya Reyes', avatarUrl: null, title: 'Head coach' }),
    delivery: ok(DELIVERY),
    playerRouting: null,
    digest: ok(true),
    emailPaused: false,
    scoring: ok({ defaultTees: 'blue', timezone: 'America/New_York' }),
    reminders: ok({ enabled: true, earlyHours: 24, lateMinutes: 60 }),
    team: ok({ id: 'preview-team', name: 'Varsity', season: '2026–27', org: { id: 'org', name: 'University of North Carolina', city: 'Chapel Hill', state: 'NC', division: 'NCAA D1', conference: 'ACC' } }),
    joinCode: ok('K7M2Q9XA'),
    golf: null,
    membership: null,
    coachhelm: ok({ coach: { enabled: true }, team: { enabled: true, disabledAt: null, isHeadCoach: true }, philosophy: phil }),
  };
}

export function playerData(onTeam: boolean, withRequest = !onTeam): ChSettingsData {
  return {
    role: 'player',
    userId: 'u-jonah',
    email: 'jonah.okafor@unc.edu',
    coachId: null,
    playerId: 'jonah',
    teamId: onTeam ? 'preview-team' : null,
    teamName: onTeam ? 'Varsity' : null,
    facts: onTeam ? PLAYER_FACTS : { ...PLAYER_FACTS, next: null },
    seasonLabel: '2026–27',
    profile: ok({ firstName: 'Jonah', lastName: 'Okafor', fullName: 'Jonah Okafor', avatarUrl: null, title: '' }),
    delivery: ok(DELIVERY),
    playerRouting: ok({ prefs: { round_review_ready: { push: true, email: false, in_app: true }, coach_assigned_goal: { push: true, email: true, in_app: true } }, quiet: false }),
    digest: null,
    emailPaused: false,
    scoring: null,
    reminders: null,
    team: null,
    joinCode: null,
    golf: ok({ handicap: '2.4', handicapIndex: '2.1', graduationYear: '2029', hometown: 'Charlotte', state: 'NC', phone: '' }),
    membership: ok({
      team: onTeam ? { id: 'preview-team', name: 'Varsity', orgName: 'University of North Carolina', rounds: 29 } : null,
      requests: withRequest ? [{ id: 'rq1', teamName: 'Wake Forest Golf', createdAt: '2026-10-12T15:00:00Z' }] : [],
    }),
    coachhelm: null,
  };
}
