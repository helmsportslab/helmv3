import type { ChHubAnnouncement, ChHubDay, ChHubTrip, ChTeamHub } from '../data/hub';
import { HUB_LONG_COURSE, HUB_LONG_NAME, HUB_ROUNDS_COACH, HUB_ROUNDS_EMPTY, HUB_ROUNDS_FAILED_SAMPLE, HUB_ROUNDS_LONG, HUB_ROUNDS_ONE, HUB_ROUNDS_PLAYER } from './fixtures-hub-rounds';

/** Team Hub sample data: design/handoff/hub-data.js (Varsity, the week of 14 October). */

const PLAYERS: Array<[string, string]> = [
  ['theo', 'Theo Marchetti'],
  ['sofia', 'Sofia Alvarez'],
  ['ava', 'Ava Lindqvist'],
  ['jonah', 'Jonah Okafor'],
  ['eli', 'Eli Brandt'],
  ['priya', 'Priya Natarajan'],
];

const ANNS: ChHubAnnouncement[] = [
  {
    id: 'a1',
    title: 'Pairings and tee times for Thursday',
    urgency: 'high',
    body: 'First group off at 8:42. Warm-up on the range from 7:30. Bring your yardage book and two dozen balls. Pairings PDF is in Documents.',
    by: 'Maya Reyes',
    byRole: 'Head coach',
    when: 'Today 2:28 PM',
    createdAt: '2026-10-14T18:28:00Z',
    needAck: true,
    acked: false,
    ackCount: 5,
    recipients: 6,
    notAcked: ['Jonah Okafor'],
    documentCount: 1,
  },
  { id: 'a2', title: 'Short-game block moves to Green 2', urgency: 'normal', body: 'Maintenance on the practice green through Friday. Same time, 3:30.', by: 'Dan Whitfield', byRole: 'Assistant coach', when: 'Yesterday', createdAt: '2026-10-13T15:00:00Z', needAck: false, acked: false, ackCount: 6, recipients: 6, documentCount: 0 },
  { id: 'a3', title: 'Team dinner after the qualifier', urgency: 'normal', body: 'Carolina Inn, 7:30 PM on Thursday. Parents welcome, RSVP by Wednesday.', by: 'Maya Reyes', byRole: 'Head coach', when: 'Oct 9', createdAt: '2026-10-09T15:00:00Z', needAck: false, acked: false, ackCount: 4, recipients: 6, documentCount: 0 },
];

const WEEK: ChHubDay[] = [
  { date: '2026-10-14', weekday: 'Tue', day: 14, trip: null, events: [{ id: 'p1', title: 'Short-game block', time: '3:30 PM', place: 'Green 2', kind: 'practice' }] },
  { date: '2026-10-15', weekday: 'Wed', day: 15, trip: null, events: [{ id: 'r1', title: 'Course prep · 9 holes', time: '3:30 PM', place: 'Finley GC', kind: 'practice' }] },
  {
    date: '2026-10-16',
    weekday: 'Thu',
    day: 16,
    trip: null,
    events: [
      { id: 'q1', title: 'Fall qualifier · round 1', time: '8:42 AM', place: 'Finley GC', kind: 'qualifier' },
      { id: 'r2', title: 'Team dinner', time: '7:30 PM', place: 'Carolina Inn', kind: 'team_event' },
    ],
  },
  { date: '2026-10-17', weekday: 'Fri', day: 17, trip: null, events: [{ id: 'r3', title: 'Recovery nine', time: '3:30 PM', place: 'Finley GC', kind: 'practice' }] },
  { date: '2026-10-18', weekday: 'Sat', day: 18, trip: null, events: [] },
  { date: '2026-10-19', weekday: 'Sun', day: 19, trip: null, events: [] },
  { date: '2026-10-20', weekday: 'Mon', day: 20, trip: null, events: [] },
];

const TRIPS: ChHubTrip[] = [
  {
    id: 'cfi',
    name: 'Carolina Fall Invitational',
    destination: 'Pine Needles · Southern Pines, NC',
    dates: 'Mon, Nov 3 – Wed 5',
    departDate: '2026-11-03',
    depart: 'Mon · 12:00 PM',
    departTime: '12:00',
    from: 'Finley lot',
    back: 'Wed · 5:00 PM',
    returnDate: '2026-11-05',
    returnTime: '17:00',
    hotel: 'Mid Pines Inn',
    transport: 'bus',
    notes: 'Practice round Monday at 3:30. Round 1 Tuesday 8:10, round 2 Wednesday 7:50.',
    uniform: 'Navy polo Tuesday, white Wednesday',
    gear: 'Rain gear, two dozen balls, yardage book',
    rooms: 'Theo and Eli · Sofia and Ava · Priya',
    flight: null,
    eventId: 'e-cfi',
    travelers: ['Theo Marchetti', 'Sofia Alvarez', 'Ava Lindqvist', 'Eli Brandt', 'Priya Natarajan'],
    travelerIds: ['theo', 'sofia', 'ava', 'eli', 'priya'],
    travelerCount: 5,
    mine: true,
    upcoming: true,
    inDays: 20,
    phase: 'before',
    plan: [{ id: 'e-cfi', title: 'Carolina Fall Invitational', date: '2026-11-03', label: 'Mon Nov 3', time: null, through: 'Wed Nov 5', location: 'Pinehurst No. 8' }],
  },
  {
    id: 'sea',
    name: 'Seahawk Intercollegiate',
    destination: 'Country Club of Landfall · Wilmington, NC',
    dates: 'Fri, Nov 14 – Sun 16',
    departDate: '2026-11-14',
    depart: 'Fri · 11:00 AM',
    departTime: '11:00',
    from: 'Finley lot',
    back: 'Sun',
    returnDate: '2026-11-16',
    returnTime: null,
    hotel: 'Hotel Ballast',
    transport: 'bus',
    notes: null,
    uniform: null,
    gear: null,
    rooms: null,
    flight: null,
    eventId: 'e-sea',
    travelers: ['Theo Marchetti', 'Sofia Alvarez', 'Ava Lindqvist', 'Jonah Okafor', 'Priya Natarajan'],
    travelerIds: ['theo', 'sofia', 'ava', 'jonah', 'priya'],
    travelerCount: 5,
    mine: false,
    upcoming: true,
    inDays: 31,
  },
];

/** Who a task went to: `open` haven't finished it, `never` weren't given it. */
const givenTo = (open: string[], never: string[] = []) => PLAYERS.filter(([id]) => !never.includes(id)).map(([id]) => ({ id, done: !open.includes(id) }));

const BASE = {
  teamId: 't1',
  teamName: 'Varsity',
  playersError: false,
  season: '2026–27',
  announcements: { rows: ANNS, error: false },
  trips: { rows: TRIPS, error: false },
  week: { days: WEEK, error: false },
  documents: {
    error: false,
    folders: [
      {
        name: 'Carolina Fall Invitational',
        files: [
          { id: 'd1', title: 'Pairings and tee times', type: 'PDF', size: '84 KB', date: 'Oct 14', at: '2026-10-14T13:00:00Z', isPublic: true },
          { id: 'd2', title: 'Hotel confirmation', type: 'PDF', size: '61 KB', date: 'Oct 13', at: '2026-10-13T15:00:00Z', isPublic: true },
          { id: 'd3', title: 'Travel waiver', type: 'PDF', size: '46 KB', date: 'Oct 10', at: '2026-10-10T15:00:00Z', isPublic: true },
        ],
      },
      {
        name: 'Team',
        files: [
          { id: 'd4', title: 'Fall 2026 schedule', type: 'PDF', size: '120 KB', date: 'Aug 20', at: '2026-08-20T15:00:00Z', isPublic: true },
          { id: 'd5', title: 'Team handbook', type: 'PDF', size: '1.2 MB', date: 'Aug 18', at: '2026-08-18T15:00:00Z', isPublic: true },
          { id: 'd6', title: 'Practice plan · week 9', type: 'DOC', size: '32 KB', date: 'Oct 12', at: '2026-10-12T15:00:00Z', isPublic: false },
        ],
      },
      { name: 'Compliance', files: [{ id: 'd7', title: 'NCAA hours log', type: 'XLS', size: '58 KB', date: 'Oct 13', at: '2026-10-13T18:00:00Z', isPublic: true }] },
    ],
  },
  updates: {
    error: false,
    rows: [
      { id: 'n1', title: 'Coach Reyes posted', body: 'Pairings for Thursday are up', href: '/golf/dashboard/team-hub?tab=ann', when: 'Today 2:28 PM', unread: true },
      { id: 'n2', title: 'Travel updated', body: 'Carolina Fall Invitational · hotel confirmed', href: '/golf/dashboard/team-hub?tab=travel', when: 'Today 1:40 PM', unread: true },
      { id: 'n3', title: 'Task due tomorrow', body: 'Sign travel waiver', href: null, when: 'Today 11:02 AM', unread: true },
      { id: 'n4', title: 'Qualifier standings moved', body: 'You’re 4th · 2 shots inside the line', href: '/golf/dashboard/qualifiers', when: 'Yesterday', unread: false },
      { id: 'n5', title: 'New document', body: 'Local rules · Pinehurst No. 2', href: null, when: 'Yesterday', unread: false },
    ],
  },
};

export const PREVIEW_HUB_PLAYER: ChTeamHub = {
  ...BASE,
  role: 'player',
  viewerPlayerId: 'theo',
  rounds: HUB_ROUNDS_PLAYER,
  players: [],
  // A player's read returns only files players can open; the coach-only ones never reach them.
  documents: { ...BASE.documents, folders: BASE.documents.folders.map((f) => ({ ...f, files: f.files.filter((x) => x.isPublic) })).filter((f) => f.files.length > 0) },
  tripEvents: { rows: [], error: false },
  rsvps: {
    error: false,
    rows: [
      { eventId: 'r1', title: 'Course prep · 9 holes', date: '2026-10-15', weekday: 'Wed', day: 15, meta: '3:30 PM · Finley GC', mandatory: false, mine: 'accepted', counts: null },
      { eventId: 'r2', title: 'Team dinner', date: '2026-10-16', weekday: 'Thu', day: 16, meta: '7:30 PM · Carolina Inn', mandatory: false, mine: 'pending', counts: null },
      { eventId: 'r3', title: 'Recovery nine', date: '2026-10-17', weekday: 'Fri', day: 17, meta: '3:30 PM · Finley GC', mandatory: true, mine: 'pending', counts: null },
    ],
  },
  tasks: {
    error: false,
    rows: [
      { id: 't4', title: 'Submit eligibility form', category: 'Compliance', description: 'Print it, sign it and hand it to the compliance office.', dueDate: '2026-10-10', due: 'Oct 10', status: 'overdue', done: null },
      { id: 't2', title: 'Post two practice rounds', category: 'Qualifier eligibility', description: null, dueDate: '2026-10-15', due: 'Tomorrow', status: 'pending', done: null },
      { id: 't1', title: 'Sign travel waiver', category: 'Carolina Fall Invitational', description: null, dueDate: '2026-10-17', due: 'Fri, Oct 17', status: 'pending', done: null },
      { id: 't3', title: 'Upload class schedule', category: 'Fall term', description: null, dueDate: '2026-10-01', due: 'Oct 1', status: 'completed', done: null },
    ],
  },
};

const EL = { id: 't4', title: 'Submit eligibility form', late: true };
const ROUNDS = { id: 't2', title: 'Post two practice rounds', late: false };
const WAIVER = { id: 't1', title: 'Sign travel waiver', late: false };
const R1 = { id: 'r1', title: 'Course prep · 9 holes' };
const R3 = { id: 'r3', title: 'Recovery nine' };

export const PREVIEW_HUB_COACH: ChTeamHub = {
  ...BASE,
  role: 'coach',
  viewerPlayerId: null,
  rounds: HUB_ROUNDS_COACH,
  players: PLAYERS.map(([id, name]) => ({ id, name })),
  tripEvents: {
    error: false,
    rows: [
      { id: 'e-cfi', title: 'Carolina Fall Invitational', date: '2026-11-03', endDate: '2026-11-05', label: 'Mon Nov 3', location: 'Pinehurst No. 8', invited: ['theo', 'sofia', 'ava', 'eli', 'priya'] },
      { id: 'e-ecu', title: 'ECU Intercollegiate', date: '2026-11-17', endDate: '2026-11-17', label: 'Mon Nov 17', location: 'Greenville CC', invited: [] },
    ],
  },
  announcements: { rows: ANNS.map((a) => ({ ...a, acked: false })), error: false },
  // P010 D3: the coach's own notifications (the loader reads the viewer's), not the player's copy.
  updates: {
    error: false,
    rows: [
      { id: 'n1', title: 'Theo acknowledged', body: 'Pairings for Thursday · 5 of 6 have now', href: '/golf/dashboard/team-hub?tab=ann', when: 'Today 2:31 PM', unread: true },
      { id: 'n2', title: 'Eli can’t make Team dinner', body: 'Thu 16 · 7:30 PM · Carolina Inn', href: '/golf/dashboard/calendar?event=r2', when: 'Today 1:52 PM', unread: true },
      { id: 'n3', title: 'Join request', body: 'Avery Lee asked to join Varsity', href: '/golf/dashboard/roster', when: 'Today 10:15 AM', unread: true },
      { id: 'n4', title: 'Task done', body: 'Priya signed the travel waiver', href: '/golf/dashboard/team-hub?tab=tasks', when: 'Yesterday', unread: false },
      { id: 'n5', title: 'Round posted', body: 'Jonah · 74, +2 at Finley GC', href: null, when: 'Yesterday', unread: false },
    ],
  },
  rsvps: {
    error: false,
    rows: [
      { eventId: 'r1', title: 'Course prep · 9 holes', date: '2026-10-15', weekday: 'Wed', day: 15, meta: '3:30 PM · Finley GC', mandatory: false, mine: null, counts: { going: 4, maybe: 1, no: 0, none: 1 } },
      { eventId: 'r2', title: 'Team dinner', date: '2026-10-16', weekday: 'Thu', day: 16, meta: '7:30 PM · Carolina Inn', mandatory: false, mine: null, counts: { going: 4, maybe: 0, no: 1, none: 1 } },
      { eventId: 'r3', title: 'Recovery nine', date: '2026-10-17', weekday: 'Fri', day: 17, meta: '3:30 PM · Finley GC', mandatory: true, mine: null, counts: { going: 3, maybe: 2, no: 0, none: 1 } },
    ],
  },
  tasks: {
    error: false,
    rows: [
      { id: 't4', title: 'Submit eligibility form', category: 'Compliance', description: 'Print it, sign it and hand it to the compliance office.', dueDate: '2026-10-10', due: 'Oct 10', status: 'overdue', done: [0, 6], given: givenTo(['ava', 'eli', 'jonah', 'priya', 'sofia', 'theo']) },
      { id: 't2', title: 'Post two practice rounds', category: 'Qualifier eligibility', description: null, dueDate: '2026-10-15', due: 'Tomorrow', status: 'pending', done: [4, 6], given: givenTo(['jonah', 'priya']) },
      { id: 't1', title: 'Sign travel waiver', category: 'Carolina Fall Invitational', description: null, dueDate: '2026-10-17', due: 'Fri, Oct 17', status: 'pending', done: [3, 5], given: givenTo(['eli', 'jonah'], ['priya']) },
      { id: 't3', title: 'Upload class schedule', category: 'Fall term', description: null, dueDate: '2026-10-01', due: 'Oct 1', status: 'completed', done: [6, 6], given: givenTo([]) },
    ],
    older: [{ id: 't0', title: 'Return the team rain suit', category: null, description: null, dueDate: '2026-06-05', due: 'Jun 5', status: 'overdue', done: [4, 6] }],
  },
  pulse: {
    rounds30: 34,
    active14: 5,
    players: 6,
    byPlayer: [
      { id: 'sofia', name: 'Sofia Alvarez', rounds: 9, recent: true },
      { id: 'theo', name: 'Theo Marchetti', rounds: 8, recent: true },
      { id: 'ava', name: 'Ava Lindqvist', rounds: 7, recent: true },
      { id: 'eli', name: 'Eli Brandt', rounds: 6, recent: true },
      { id: 'priya', name: 'Priya Natarajan', rounds: 4, recent: true },
      { id: 'jonah', name: 'Jonah Okafor', rounds: 0, recent: false },
    ],
  },
  // Who owes what, in agreement with the rows above: one reply missing per event, Jonah's acknowledgement, and the
  // open assignments behind each task's figure (t4 0/6, t2 4/6, t1 3/5).
  ledger: [
    { id: 'ava', name: 'Ava Lindqvist', replies: [], posts: [], tasks: [EL], rounds: { n: 7, recent: true } },
    { id: 'eli', name: 'Eli Brandt', replies: [], posts: [], tasks: [EL, WAIVER], rounds: { n: 6, recent: true } },
    { id: 'jonah', name: 'Jonah Okafor', replies: [R1, R3], posts: [{ id: 'a1', title: 'Pairings and tee times for Thursday' }], tasks: [EL, ROUNDS, WAIVER], rounds: { n: 0, recent: false } },
    { id: 'priya', name: 'Priya Natarajan', replies: [{ id: 'r2', title: 'Team dinner' }], posts: [], tasks: [EL, ROUNDS], rounds: { n: 4, recent: true } },
    { id: 'sofia', name: 'Sofia Alvarez', replies: [], posts: [], tasks: [EL], rounds: { n: 9, recent: true } },
    { id: 'theo', name: 'Theo Marchetti', replies: [], posts: [], tasks: [EL], rounds: { n: 8, recent: true } },
  ],
};

const empty = (d: ChTeamHub): ChTeamHub => ({
  ...d,
  rsvps: { rows: [], error: false },
  tripEvents: { rows: [], error: false },
  announcements: { rows: [], error: false },
  trips: { rows: [], error: false },
  tasks: { rows: [], error: false },
  documents: { folders: [], error: false },
  updates: { rows: [], error: false },
  rounds: HUB_ROUNDS_EMPTY,
  week: { days: d.week.days.map((x) => ({ ...x, events: [], trip: null })), error: false },
  ledger: d.ledger?.map((r) => ({ ...r, replies: [], posts: [], tasks: [] })),
});
export const PREVIEW_HUB_PLAYER_EMPTY = empty(PREVIEW_HUB_PLAYER);
export const PREVIEW_HUB_COACH_EMPTY = empty(PREVIEW_HUB_COACH);

const failed = (d: ChTeamHub): ChTeamHub => ({
  ...d,
  players: [],
  playersError: d.role === 'coach',
  rsvps: { rows: [], error: true },
  announcements: { rows: [], error: true },
  trips: { rows: [], error: true },
  tasks: { rows: [], error: true },
  documents: { folders: [], error: true },
  updates: { rows: [], error: true },
  rounds: HUB_ROUNDS_FAILED_SAMPLE,
  week: { days: [], error: true },
  pulse: d.pulse === undefined ? undefined : null,
  ledger: d.ledger ? [] : undefined,
});
export const PREVIEW_HUB_PLAYER_FAILED = failed(PREVIEW_HUB_PLAYER);
export const PREVIEW_HUB_COACH_FAILED = failed(PREVIEW_HUB_COACH);
/** Some reads failed and the rest answered: Announcements and Tasks say so in place, the rest of the Hub draws. */
export const PREVIEW_HUB_COACH_PARTIAL: ChTeamHub = { ...PREVIEW_HUB_COACH, announcements: { rows: [], error: true }, tasks: { rows: [], error: true } };

/** ?state=one: one of everything, so there are no peeking slips, no pager, and the copy is singular. */
const one = (d: ChTeamHub): ChTeamHub => ({
  ...d,
  rounds: { ...HUB_ROUNDS_ONE, rows: HUB_ROUNDS_ONE.rows.map((r) => (d.role === 'player' ? { ...r, playerId: 'theo', player: 'Theo Marchetti', posted: 1 } : r)) },
  trips: { ...d.trips, rows: d.trips.rows.slice(0, 1) },
  tasks: { ...d.tasks, rows: d.tasks.rows.slice(0, 1) },
  documents: { ...d.documents, folders: d.documents.folders.slice(0, 1).map((f) => ({ ...f, files: f.files.slice(0, 1) })) },
});
export const PREVIEW_HUB_COACH_ONE = one(PREVIEW_HUB_COACH);
export const PREVIEW_HUB_PLAYER_ONE = one(PREVIEW_HUB_PLAYER);

/** ?state=roundsfail: only the rounds read failed; every other section answered. */
export const PREVIEW_HUB_COACH_ROUNDSFAIL: ChTeamHub = { ...PREVIEW_HUB_COACH, rounds: HUB_ROUNDS_FAILED_SAMPLE };
export const PREVIEW_HUB_PLAYER_ROUNDSFAIL: ChTeamHub = { ...PREVIEW_HUB_PLAYER, rounds: HUB_ROUNDS_FAILED_SAMPLE };
/** The player's some-reads-failed case: Announcements and To do didn't load (the coach's `partial` is the same two). */
export const PREVIEW_HUB_PLAYER_PARTIAL: ChTeamHub = { ...PREVIEW_HUB_PLAYER, announcements: { rows: [], error: true }, tasks: { rows: [], error: true } };

/**
 * ?state=long: 40-character names, a 60-character course, event, trip, task and file titles, and a 300-word notice, every
 * one a single run with few break points: what overflows is seen here (I-1, I-3, I-4, I-11).
 */
const LONG_TITLE = 'Quarterfinal pairings and warm-up assignments for the Carolina Fall Invitational';
const NOTICE = Array.from({ length: 300 }, (_, i) => ['Bring', 'your', 'yardage', 'book', 'and', 'two', 'dozen', 'balls', 'to', 'the', 'range'][i % 11]).join(' ') + '.';
const long = (d: ChTeamHub): ChTeamHub => ({
  ...d,
  teamName: HUB_LONG_NAME,
  rounds: { ...HUB_ROUNDS_LONG, rows: d.role === 'player' ? HUB_ROUNDS_LONG.rows.map((r) => ({ ...r, playerId: 'theo', player: HUB_LONG_NAME })) : HUB_ROUNDS_LONG.rows, total: 25 },
  announcements: { ...d.announcements, rows: d.announcements.rows.map((a, i) => (i === 0 ? { ...a, title: LONG_TITLE, body: NOTICE, by: HUB_LONG_NAME } : { ...a, title: `${LONG_TITLE} ${i + 1}` })) },
  trips: { ...d.trips, rows: d.trips.rows.map((t) => ({ ...t, name: `${HUB_LONG_COURSE} Invitational`, destination: HUB_LONG_COURSE })) },
  tasks: { ...d.tasks, rows: d.tasks.rows.map((t) => ({ ...t, title: `${LONG_TITLE}: ${t.title}` })) },
  documents: { ...d.documents, folders: d.documents.folders.map((f) => ({ ...f, files: f.files.map((x) => ({ ...x, title: `${HUB_LONG_COURSE} ${x.title}` })) })) },
  week: { ...d.week, days: d.week.days.map((day) => ({ ...day, events: day.events.map((e) => ({ ...e, title: `${LONG_TITLE}`, place: HUB_LONG_COURSE })) })) },
});
export const PREVIEW_HUB_COACH_LONG = long(PREVIEW_HUB_COACH);
export const PREVIEW_HUB_PLAYER_LONG = long(PREVIEW_HUB_PLAYER);
