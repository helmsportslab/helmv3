import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

const logged = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async (m: string) => void logged.calls.push(m)) }));

import { notificationFacts, subjectOf, type NoticeRow } from '../notification-details';

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [EVENT, TASK, POST, CHAT, P1, P2, LEFT, COACH] = [1, 2, 3, 4, 5, 6, 7, 8].map(id) as [string, string, string, string, string, string, string, string];
const NOW = new Date('2026-10-14T18:40:00Z');
const members = [
  { player_id: P1, status: 'active' },
  { player_id: P2, status: 'active' },
  { player_id: LEFT, status: 'inactive' },
];
const person = (first_name: string, last_name: string) => ({ first_name, last_name });

const tables = () => ({
  golf_players: [
    { id: P1, user_id: 'u-p1', first_name: 'Ada', last_name: 'Quill', graduation_year: 2027, handicap: 0, handicap_index: 1.4, hometown: 'Raleigh', state: 'NC' },
    { id: P2, user_id: 'u-p2', first_name: 'Theo', last_name: 'Marchetti', graduation_year: null, handicap: 0, handicap_index: null, hometown: null, state: null },
  ],
  golf_coaches: [{ id: COACH, user_id: 'u-coach', full_name: 'Robin Tester' }],
  golf_events: [
    { id: EVENT, title: 'Range work', start_time: '2026-10-15T13:00:00Z', end_time: '2026-10-15T15:00:00Z', all_day: false, location: ' North range ', requires_rsvp: true, cancelled_at: null, team: { timezone: 'America/New_York', members } },
  ],
  golf_event_attendance: [
    { id: 'a1', event_id: EVENT, player_id: P1, status: 'accepted', player: person('Ada', 'Quill') },
    { id: 'a2', event_id: EVENT, player_id: P2, status: 'pending', player: person('Theo', 'Marchetti') },
    { id: 'a3', event_id: EVENT, player_id: LEFT, status: 'accepted', player: person('Gone', 'Away') },
  ],
  golf_tasks: [{ id: TASK, title: 'Send your schedule', due_date: '2026-10-12', status: 'pending', team: { timezone: 'America/New_York', members } }],
  golf_task_assignments: [
    { id: 't1', task_id: TASK, player_id: P1, status: 'completed' },
    { id: 't2', task_id: TASK, player_id: P2, status: 'pending' },
    { id: 't3', task_id: TASK, player_id: LEFT, status: 'pending' },
  ],
  golf_announcements: [{ id: POST, created_by: COACH, requires_acknowledgement: true }],
  golf_announcement_recipients: [
    { id: 'r1', announcement_id: POST, player_id: P1 },
    { id: 'r2', announcement_id: POST, player_id: P2 },
  ],
  golf_announcement_acknowledgements: [{ id: 'k1', announcement_id: POST, player_id: P2 }],
  golf_conversation_participants: [{ id: 'c1', conversation_id: CHAT, user_id: 'u-p1' }],
});

const row = (key: string, action_url: string, over: Partial<NoticeRow> = {}): NoticeRow => ({
  key,
  item: { category: 'events', title: 'Event reminder', body: 'Tomorrow at 9', action_url } as NoticeRow['item'],
  kind: null,
  playerId: null,
  ...over,
});
const ROWS: NoticeRow[] = [
  row('event', `/golf/dashboard/calendar?event=${EVENT}`, { kind: 'event_reminder' }),
  row('task', `/golf/dashboard/team-hub?tab=tasks&task=${TASK}`),
  row('post', `/golf/dashboard/team-hub?tab=ann&post=${POST}`),
  row('chat', `/golf/dashboard/messages?conversation=${CHAT}`, { item: { category: 'messages', title: 'Message from Ada Quill', body: 'hi', action_url: `/golf/dashboard/messages?conversation=${CHAT}` } as NoticeRow['item'] }),
  row('join', '/golf/dashboard/roster', { item: { category: 'pipeline', title: 'New Join Request', body: null, action_url: '/golf/dashboard/roster' } as NoticeRow['item'], playerId: P1 }),
];

let fake: FakeSupabase;
const read = (user: string, rows = ROWS) => notificationFacts(fake as unknown as Parameters<typeof notificationFacts>[0], user, rows, NOW);
beforeEach(() => {
  logged.calls.length = 0;
  fake = createFakeSupabase({ user: { id: 'u-coach' }, tables: tables() });
});

describe('what a notice is about', () => {
  it('is the one record its address names, and nothing for a page', () => {
    expect(subjectOf(`/golf/dashboard/calendar?event=${EVENT}`)).toEqual({ kind: 'event', id: EVENT });
    expect(subjectOf(`/golf/dashboard/rounds/${EVENT}/review`)).toEqual({ kind: 'round', id: EVENT });
    expect(subjectOf(`/golf/dashboard/tournaments/${EVENT}#x`)).toEqual({ kind: 'tournament', id: EVENT });
    expect(subjectOf('/golf/dashboard/calendar?event=not-an-id')).toBeNull();
    expect(subjectOf('/golf/dashboard/roster')).toBeNull();
    expect(subjectOf(null)).toBeNull();
  });
});

describe('a coach', () => {
  it('sees the team’s counts, without players who have left', async () => {
    const f = await read('u-coach');
    expect(f.get('event')?.detail).toMatchObject({ t: 'event', place: 'North range', zone: 'America/New_York', note: null, own: null, replies: { going: 1, waiting: 1, invited: 2, faces: [{ id: P1, name: 'Ada Quill' }] } });
    expect(f.get('task')?.detail).toEqual({ t: 'task', title: 'Send your schedule', dueOn: '2026-10-12', inDays: -2, late: true, done: 1, of: 2, own: null });
    expect(f.get('post')?.detail).toEqual({ t: 'post', acknowledged: 1, of: 2, own: null });
    expect(f.get('join')).toEqual({ detail: { t: 'joiner', gradYear: 2027, handicap: 1.4, from: 'Raleigh, NC' }, person: { id: P1, name: 'Ada Quill' } });
  });

  it('a message is its sender’s coin, a post its author’s (known by coach id)', async () => {
    const f = await read('u-coach');
    expect(f.get('chat')?.person).toEqual({ id: P1, name: 'Ada Quill' });
    expect(f.get('post')?.person).toEqual({ id: 'u-coach', name: 'Robin Tester' });
  });
});

describe('a player', () => {
  it('gets their own answer, task and acknowledgement, never a count or a teammate’s name', async () => {
    const f = await read('u-p2');
    expect(f.get('event')?.detail).toMatchObject({ replies: null, own: 'pending' });
    expect(f.get('task')?.detail).toMatchObject({ done: null, of: null, own: 'open' });
    expect(f.get('post')?.detail).toEqual({ t: 'post', acknowledged: null, of: null, own: 'acknowledged' });
    expect(JSON.stringify([f.get('event'), f.get('task'), f.get('post')])).not.toMatch(/Ada|Quill/);
  });
});

describe('a read that fails', () => {
  const failing = (table: string) => {
    const from = fake.from.bind(fake);
    fake.from = ((t: string) => {
      if (t === table) throw new Error('network');
      return from(t);
    }) as typeof fake.from;
  };
  it('throws nothing at the bell: the cards keep their words, and it is logged', async () => {
    failing('golf_events');
    await expect(read('u-coach')).resolves.toBeInstanceOf(Map);
    expect(logged.calls.join()).toMatch(/notificationFacts/);
  });
  it('who is asking can’t be read: nothing is told, rather than a coach’s counts to a player', async () => {
    const from = fake.from.bind(fake);
    fake.from = ((t: string) => {
      const real = from(t);
      if (t !== 'golf_players') return real;
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'timeout' } }) }) }) };
    }) as unknown as typeof fake.from;
    expect((await read('u-p2')).size).toBe(0);
  });
});
