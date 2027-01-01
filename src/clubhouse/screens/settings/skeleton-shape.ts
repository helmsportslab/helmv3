import type { ChSettingsSection } from './model';

/**
 * Each section's cards while they load: the titles and the lines under them (known before the read) over blocks as tall as
 * the loaded card's (measured at 1440 and 402, 30 Dec 2026), so nothing moves when the words land. A test holds the titles
 * to the loaded page's (settings-loading-shape.test.tsx). A card only some people have (a coach waiting for approval,
 * a head coach's invitations) is not drawn.
 */
export type SkelBlock =
  /** A setting: its name, a line of help, its control at the end (`plain`: words only). */
  | { as: 'row'; h: number; help?: boolean; plain?: boolean }
  /** Rows of fields, one or two across; `help` is the extra height of the help under the last row, `wide` a last field on its own that fills the row. */
  | { as: 'fields'; rows: ReadonlyArray<1 | 2>; help?: number; wide?: boolean }
  | { as: 'photo' }
  | { as: 'sliders'; h: number; n: number }
  /** Something filled: the team code, a table. */
  | { as: 'table'; h: number; n: number }
  | { as: 'well'; h: number }
  | { as: 'line'; h: number };

export interface SkelCard {
  title: string;
  sub?: string;
  body: readonly SkelBlock[];
}

const row = (h = 59, help = true): SkelBlock => ({ as: 'row', h, help });
const first = row(44);
/** Said by the loading card and the loaded one (LiveRounds.tsx, course-location.tsx). */
export const LIVE_NOTE = 'Who can follow a round while you play it. They see your score and the hole you’re on, not your location.';
export const COURSE_NOTE =
  'Saves where your home course is, so sunset times match it. Set it while you’re at the course. Your team sees it, to about half a mile. Until it’s set, sunset times follow your team’s time zone.';
const DANGER = 'Things that can’t be undone.';

const signIn: readonly SkelCard[] = [
  { title: 'Email', sub: 'Where GolfHelm sends sign-in links and email notifications.', body: [{ as: 'row', h: 44, help: true, plain: true }, { as: 'fields', rows: [1], wide: true }] },
  { title: 'Password', sub: 'You’ll confirm your current password first.', body: [{ as: 'fields', rows: [1, 2], help: 46 }] },
  { title: 'Help and legal', body: [{ as: 'table', h: 114, n: 3 }, row(44, false)] },
];
const accountFoot: readonly SkelCard[] = [
  { title: 'Blocked people', sub: 'You don’t see their messages, and they can’t start a new conversation with you. They aren’t told.', body: [{ as: 'row', h: 44, help: false }] },
  { title: 'Session', body: [first] },
  { title: 'Danger zone', sub: DANGER, body: [first] },
];
const device: readonly SkelCard[] = [{ title: 'This device', sub: 'Saved on this device only. Changes apply right away.', body: [first, row(), row(), row(), row(), row(), row()] }];

export const DESK_SHAPE: Record<'coach' | 'player', Partial<Record<ChSettingsSection, readonly SkelCard[]>>> = {
  coach: {
    account: [
      { title: 'Profile', sub: 'How players and staff see you across GolfHelm.', body: [{ as: 'photo' }, { as: 'fields', rows: [2], help: 46 }] },
      ...signIn,
      { title: 'Privacy', body: [first, row(78)] },
      ...accountFoot,
    ],
    notifications: [
      {
        title: 'Email and push',
        sub: 'Which updates reach you, and how. Changes save as you make them. Requests to join your team show in the bell.',
        body: [first, row(), { as: 'table', h: 212, n: 4 }, first],
      },
    ],
    team: [
      { title: 'Invite players', sub: 'Players who sign up with your team code or open your invite link join right away. You can remove anyone from Roster.', body: [{ as: 'well', h: 84 }, row(78)] },
      { title: 'Team details', sub: 'Shown to your players, and on invites and exports.', body: [{ as: 'fields', rows: [2], help: 27 }, { as: 'line', h: 19 }, { as: 'fields', rows: [1, 2, 2] }, row()] },
      { title: 'Coaching staff', sub: 'Everyone with coaching access to this team.', body: [row(44, false), row()] },
      { title: 'Team defaults', sub: 'Defaults for new rounds.', body: [row(44, false)] },
      { title: 'Event reminders', sub: 'Players who haven’t replied get a nudge before each event.', body: [row(44, false), { as: 'sliders', h: 190, n: 2 }] },
      { title: 'School calendar', sub: 'Class status follows these dates. Outside them, no one shows as in class.', body: [first, row(47, false), row()] },
      { title: 'Course location', sub: COURSE_NOTE, body: [{ as: 'line', h: 32 }, { as: 'fields', rows: [1], help: 27, wide: true }, { as: 'line', h: 45 }] },
    ],
    coachhelm: [
      { title: 'CoachHelm', sub: 'The AI coaching assistant on your dashboards.', body: [first, row()] },
      { title: 'How sure CoachHelm must be', sub: 'Below this, or before a player has enough rounds, CoachHelm says nothing.', body: [first, { as: 'sliders', h: 241, n: 2 }] },
      { title: 'Analysis windows', sub: 'How far back CoachHelm and Stats look.', body: [{ as: 'sliders', h: 224, n: 2 }, row()] },
      { title: 'Display', sub: 'How much each CoachHelm note says. The strokes-gained baseline follows your team: the Tour for men’s teams, the women’s tour for women’s.', body: [row(44, false)] },
    ],
    preferences: device,
  },
  player: {
    account: [
      { title: 'Profile', sub: 'How your coaches and teammates see you.', body: [{ as: 'photo' }, { as: 'fields', rows: [2] }] },
      ...signIn,
      { title: 'Privacy', body: [row(61), row(78)] },
      ...accountFoot,
    ],
    golf: [
      { title: 'Golf details', sub: 'Your coaches and teammates see your handicap and class on the roster.', body: [{ as: 'fields', rows: [2, 2, 1] }] },
      { title: 'Live rounds', sub: LIVE_NOTE, body: [row(44, false), row()] },
      { title: 'Team', sub: 'The team you play for on GolfHelm.', body: [first] },
      { title: 'Danger zone', sub: DANGER, body: [first] },
    ],
    notifications: [
      { title: 'Email and push', sub: 'Which updates reach you, and how. Changes save as you make them.', body: [first, row(), { as: 'table', h: 253, n: 5 }] },
      { title: 'During class', sub: 'Pushes can wait until class ends.', body: [first] },
      { title: 'CoachHelm updates', sub: 'Round reviews, goals and insights from CoachHelm. Choose how each kind reaches you.', body: [first, { as: 'table', h: 703, n: 11 }] },
    ],
    preferences: device,
  },
};

/** The phone's groups: a title (or none), each row's height, and how many lines the note under them takes. */
export interface SkelGroup {
  title?: string;
  rows: readonly number[];
  note?: number;
}
const R = 58;
const phoneAccount = (privacy: number): readonly SkelGroup[] => [
  { title: 'Profile', rows: [R], note: 1 },
  { title: 'Sign in', rows: [R, R], note: 3 },
  { title: 'Privacy', rows: [R], note: privacy },
  { rows: [R], note: 3 },
  { rows: [R], note: 2 },
  { rows: [R] },
];
const phoneDevice: readonly SkelGroup[] = [{ title: 'This device', rows: [R, 104, R, R, 85, R, 74], note: 1 }];

/** `lead`: the lines under the section's title. `invite`: the team code's green card opens the page. */
export const PHONE_SHAPE: Record<'coach' | 'player', Partial<Record<ChSettingsSection, { lead?: number; invite?: boolean; groups: readonly SkelGroup[] }>>> = {
  coach: {
    account: { groups: phoneAccount(2) },
    notifications: {
      lead: 3,
      groups: [
        { rows: [R], note: 1 },
        { title: 'This device', rows: [R, R] },
        { title: 'Email and push', rows: [R, R, R] },
        { title: 'Email', rows: [R] },
      ],
    },
    team: {
      invite: true,
      groups: [
        { title: 'Team details', rows: [R, R, 74, R], note: 2 },
        { title: 'Coaching staff', rows: [R, 74], note: 1 },
        { title: 'Team defaults', rows: [R], note: 1 },
        { title: 'Event reminders', rows: [R, R, R], note: 2 },
        { title: 'School calendar', rows: [R, R, R], note: 2 },
        { title: 'Course location', rows: [R, R, R], note: 5 },
      ],
    },
    coachhelm: {
      lead: 1,
      groups: [
        { title: 'On and off', rows: [85, 85], note: 1 },
        { title: 'How sure CoachHelm must be', rows: [R, 152, 152], note: 3 },
        { title: 'Analysis windows', rows: [152, 133, R], note: 2 },
        { title: 'Display', rows: [R], note: 3 },
      ],
    },
    preferences: { groups: phoneDevice },
  },
  player: {
    account: { groups: phoneAccount(4) },
    golf: {
      groups: [
        { title: 'Golf details', rows: [R, R, R, R, R], note: 2 },
        { title: 'Live rounds', rows: [R, R], note: 3 },
        { title: 'Team', rows: [R], note: 1 },
        { rows: [R] },
      ],
    },
    notifications: {
      lead: 2,
      groups: [
        { rows: [R], note: 1 },
        { title: 'During class', rows: [R], note: 2 },
        { title: 'This device', rows: [R, R] },
        { title: 'Email and push', rows: [R, R, R, R] },
        { title: 'CoachHelm updates', rows: [R, R, R, R], note: 2 },
        { title: 'All CoachHelm updates', rows: [R, R, R] },
      ],
    },
    preferences: { groups: phoneDevice },
  },
};
