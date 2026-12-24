import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

/**
 * Ask CoachHelm (P013): the server loader and the route that hands it to a coach and never to a player
 * (docs/clubhouse/catalog/coachhelm.md: CH-13221, 13222, 13223, 13224, 13320, 13321, 13322, 13420).
 */

const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const ctxState = vi.hoisted(() => ({ ctx: null as unknown, error: null as unknown, pulse: null as unknown }));
vi.mock('@/lib/coachhelm/v3/chat/request-cache', () => ({
  getCoachChatContext: () => (ctxState.error ? Promise.reject(ctxState.error) : Promise.resolve(ctxState.ctx)),
  getCoachProgramPulse: () => Promise.resolve(ctxState.pulse),
}));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));
const askSpy = vi.hoisted(() => vi.fn());
vi.mock('../data/coachhelm-chat', () => ({ loadAskCoachHelm: askSpy }));
const gateSpy = vi.hoisted(() => vi.fn());
vi.mock('../data/coachhelm', () => ({
  loadCoachCoachHelm: vi.fn(() => Promise.resolve({ board: 'coach' })),
  loadPlayerCoachHelm: vi.fn(() => Promise.resolve({ board: 'player' })),
  loadCoachHelmGate: gateSpy,
  emptyCoachHelm: (off: unknown) => ({ board: 'off', off }),
}));
vi.mock('../screens/coachhelm/chat/Ask', () => ({ Ask: () => null }));

import { ClubhouseCoachHelmRoute } from '../routes/coachhelm';
import { underSwitchFrame } from './route-view';
import { resetSurfaceColumnCheck } from '@/lib/coachhelm/v3/chat/persistence';
import { AskSkeleton } from '../screens/coachhelm/chat/AskSkeleton';
import { loadCoachCoachHelm, loadPlayerCoachHelm } from '../data/coachhelm';

const { loadAskCoachHelm: load } = await vi.importActual<typeof import('../data/coachhelm-chat')>('../data/coachhelm-chat');

const ROSTER = [
  { id: 'p1', name: 'Jonah Okafor', first_name: 'Jonah', last_name: 'Okafor', graduation_year: 2027 },
  { id: 'p2', name: 'Eli Brandt', first_name: 'Eli', last_name: 'Brandt', graduation_year: 2028 },
];
const ctx = (over: Record<string, unknown> = {}) => ({ coach_id: 'c1', user_id: 'u1', team_id: 't1', team_name: 'Finley University', timezone: 'America/New_York', roster: ROSTER, ...over });
const pulse = (over: Record<string, unknown> = {}) => ({
  items: [{ id: 'rsvp-1', headline: '2 players haven’t replied to Hilltop', evidence: 'Sat 8:00 AM · 6 of 8 replied', tone: 'attention', weight: 85, action: { label: 'Open calendar', href: '/golf/dashboard/calendar' }, ask: 'Send an RSVP reminder for Hilltop' }],
  latest_round_at: '2026-09-29T15:00:00Z',
  players_without_rounds: 0,
  players_with_recent_rounds: 4,
  recent_window_days: 30,
  active_roster: 4,
  as_of: '2026-09-30T18:05:00.000Z',
  ...over,
});
const CONV = '4f6f3b0e-3c5f-4a36-9d4a-0a6d1f2f9e11';

beforeEach(() => {
  resetSurfaceColumnCheck();
  logServer.mockReset();
  askSpy.mockReset();
  vi.mocked(loadCoachCoachHelm).mockClear();
  vi.mocked(loadPlayerCoachHelm).mockClear();
  gateSpy.mockReset();
  gateSpy.mockResolvedValue({ status: 'on' });
  ctxState.ctx = ctx();
  ctxState.error = null;
  ctxState.pulse = pulse();
  tables.current = {
    golf_coachhelm_chat_conversations: (filters) => {
      const byId = filters.find(([k]) => k === 'eq');
      if (byId) return { data: byId[1][1] === CONV ? { id: CONV, title: 'Putting inside 6 feet' } : null };
      return {
        data: [
          { id: CONV, title: 'Putting inside 6 feet', updated_at: '2026-09-30T17:30:00Z' },
          { id: 'c2', title: null, updated_at: '2026-09-20T17:30:00Z' },
        ],
      };
    },
    // As the database answers: in the order asked for (the loader reads the newest page, newest first).
    golf_coachhelm_chat_messages: (filters) => {
      const rows = [
        { id: 'm1', conversation_id: CONV, role: 'user', content: 'Why are we missing short putts?', tool_calls: null, tool_results: null, cost_usd: null, created_at: '2026-09-30T17:29:00Z', client_turn_id: 'k1', status: null, ui_parts: null },
        { id: 'm2', conversation_id: CONV, role: 'assistant', content: 'Mostly downhill.', tool_calls: null, tool_results: null, cost_usd: 0.02, created_at: '2026-09-30T17:29:10Z', client_turn_id: 'k1', status: 'complete', ui_parts: null },
      ];
      const newestFirst = filters.some(([k, args]) => k === 'order' && (args[1] as { ascending?: boolean } | undefined)?.ascending === false);
      return { data: newestFirst ? [...rows].reverse() : rows };
    },
  };
});

describe('loadAskCoachHelm', () => {
  it('each chat carries its team, named as the team menu names it, and an opened chat carries its own', async () => {
    ctxState.ctx = ctx({ gender: 'mens' });
    tables.current.golf_coachhelm_chat_conversations = (filters) => {
      if (filters.some(([k]) => k === 'eq')) return { data: { id: CONV, title: 'Putting', team_id: 't2' } };
      return {
        data: [
          { id: CONV, title: 'Putting', updated_at: '2026-09-30T17:30:00Z', team_id: 't2' },
          { id: 'c2', title: 'Lineup', updated_at: '2026-09-29T17:30:00Z', team_id: 't1' },
          { id: 'c3', title: 'Old', updated_at: '2026-09-20T17:30:00Z', team_id: null },
          { id: 'c4', title: 'Left team', updated_at: '2026-09-19T17:30:00Z', team_id: 't3' },
        ],
      };
    };
    tables.current.golf_teams = { data: [{ id: 't2', name: 'Finley University', gender: 'womens' }] };
    const res = await load({ conversationId: CONV });
    if (res.status !== 'ready') throw new Error('ready expected');
    expect(res.data.team).toEqual({ id: 't1', label: "Men's · Finley University" });
    expect(res.data.conversations.list.map((c) => c.team?.label ?? null)).toEqual(["Women's · Finley University", "Men's · Finley University", null, null]);
    expect(res.data.thread?.team).toEqual({ id: 't2', label: "Women's · Finley University" });
  });

  it('where chats can’t keep a team yet, the chats and the opened one still read, without a team', async () => {
    const withoutTeam = tables.current.golf_coachhelm_chat_conversations as (f: Array<[string, unknown[]]>) => object;
    tables.current.golf_coachhelm_chat_conversations = (f) =>
      String(f.find(([k]) => k === 'select')?.[1][0]).includes('team_id') ? { error: { code: '42703', message: 'column golf_coachhelm_chat_conversations.team_id does not exist' } } : withoutTeam(f);
    const res = await load({ conversationId: CONV });
    if (res.status !== 'ready') throw new Error('ready expected');
    expect(res.data.conversations).toMatchObject({ error: false, list: [{ id: CONV, team: null }, { id: 'c2', team: null }] });
    expect(res.data.thread).toMatchObject({ id: CONV, team: null });
  });

  it('a deleted (archived) chat is neither listed nor opened, History is bounded, and a thread reads its newest page', async () => {
    const seen: Record<string, Array<[string, unknown[]]>> = {};
    const conv = tables.current.golf_coachhelm_chat_conversations as (f: Array<[string, unknown[]]>) => unknown;
    const msgs = tables.current.golf_coachhelm_chat_messages as (f: Array<[string, unknown[]]>) => unknown;
    tables.current.golf_coachhelm_chat_conversations = (f) => {
      const cols = String(f.find(([k]) => k === 'select')?.[1][0] ?? '');
      if (cols === 'id, title, updated_at, team_id') seen.list = f;
      else if (cols === 'id, title, team_id') seen.one = f;
      return conv(f) as never;
    };
    tables.current.golf_coachhelm_chat_messages = (f) => {
      seen.msgs = f;
      return msgs(f) as never;
    };
    await load({ conversationId: CONV });
    expect(seen.list).toContainEqual(['is', ['archived_at', null]]);
    expect(seen.list!.find(([k]) => k === 'limit')?.[1][0]).toBeGreaterThan(0);
    expect(seen.one).toContainEqual(['is', ['archived_at', null]]);
    expect(seen.msgs).toContainEqual(['order', ['created_at', { ascending: false }]]);
    expect(seen.msgs!.find(([k]) => k === 'limit')?.[1][0]).toBeGreaterThan(0);
  });

  it('a long chat says there is more before the page drawn, with the cursor; a short one says nothing is older', async () => {
    const mk = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `m${n - i}`,
        conversation_id: CONV,
        role: 'user',
        content: `q${n - i}`,
        created_at: new Date(Date.UTC(2026, 8, 1, 0, 0, n - i)).toISOString(),
        client_turn_id: `t${n - i}`,
        status: null,
        ui_parts: null,
        tool_calls: null,
        tool_results: null,
        cost_usd: null,
      }));
    const asked: number[] = [];
    tables.current.golf_coachhelm_chat_messages = (f) => {
      const limit = Number(f.find(([k]) => k === 'limit')?.[1][0]);
      asked.push(limit);
      return { data: mk(Math.min(limit, 201)) } as never;
    };
    const long = await load({ conversationId: CONV });
    if (long.status !== 'ready') throw new Error('ready expected');
    expect(asked[0]).toBe(201);
    expect(long.data.thread?.messages).toHaveLength(200);
    // The oldest message DRAWN is m2 (m1 is the extra row, kept out): the cursor is its time.
    expect(long.data.thread?.earlier).toEqual({ before: new Date(Date.UTC(2026, 8, 1, 0, 0, 2)).toISOString() });

    tables.current.golf_coachhelm_chat_messages = () => ({ data: mk(3) }) as never;
    const short = await load({ conversationId: CONV });
    if (short.status !== 'ready') throw new Error('ready expected');
    expect(short.data.thread?.earlier).toBeNull();
  });

  it('a restored question carries the key it was sent under', async () => {
    const res = await load({ conversationId: CONV });
    if (res.status !== 'ready') throw new Error('ready expected');
    const users = res.data.thread?.messages.filter((m) => m.role === 'user') ?? [];
    expect(users.length).toBeGreaterThan(0);
    for (const m of users) expect((m.metadata as { client_turn_id?: string } | undefined)?.client_turn_id).toBeTruthy();
  });

  it('CH-13221 a chat context that does not load is its own result (failed), logged, and never a thrown page', async () => {
    ctxState.error = new Error('No active team for this coach');
    expect(await load()).toEqual({ status: 'failed' });
    expect(logServer).toHaveBeenCalledWith('coachhelm.ask', 'context', expect.any(Error), 'coachhelm');
  });

  it('CH-13321 an empty roster is the first-run page, with the team name and no chat', async () => {
    ctxState.ctx = ctx({ roster: [] });
    expect(await load()).toEqual({ status: 'noRoster', teamName: 'Finley University' });
  });

  it('reads the team, the roster (id and name only), the openers, the findings, the coverage line, the as-of time in the team zone and the chats', async () => {
    const res = await load();
    expect(res.status).toBe('ready');
    if (res.status !== 'ready') return;
    const d = res.data;
    expect(d.teamName).toBe('Finley University');
    expect(d.players).toEqual([
      { id: 'p1', name: 'Jonah Okafor' },
      { id: 'p2', name: 'Eli Brandt' },
    ]);
    expect(d.suggestions.map((s) => s.id)).toEqual(['brief', 'strokes', 'trending', 'week']);
    expect(d.pulse?.findings).toEqual([
      {
        id: 'rsvp-1',
        category: 'Schedule',
        headline: '2 players haven’t replied to Hilltop',
        evidence: 'Sat 8:00 AM · 6 of 8 replied',
        tone: 'attention',
        ask: 'Send an RSVP reminder for Hilltop',
        link: { label: 'Open calendar', href: '/golf/dashboard/calendar' },
      },
    ]);
    expect(d.pulse?.coverage).toBe('All 4 players have a round in the last 30 days.');
    expect(d.pulse?.asOfLabel?.replace(/\s/g, ' ')).toBe('2:05 PM');
    expect(d.conversations).toEqual({
      list: [
        { id: CONV, title: 'Putting inside 6 feet', updatedAt: '2026-09-30T17:30:00Z', team: null },
        { id: 'c2', title: 'Untitled chat', updatedAt: '2026-09-20T17:30:00Z', team: null },
      ],
      error: false,
    });
    expect(d.thread).toBeNull();
    expect(d.notFound).toBe(false);
    expect(d.threadFailed).toBe(false);
  });

  it('CH-13322 players and no recorded round between them is noRounds, with no strokes or trending opener', async () => {
    ctxState.pulse = pulse({ items: [], players_without_rounds: 4, players_with_recent_rounds: 0, active_roster: 4 });
    const res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.noRounds).toBe(true);
    expect(res.data.suggestions.map((s) => s.id)).toEqual(['week']);
    expect(res.data.pulse?.coverage).toBe('No player has a recorded round yet.');
  });

  it('option A’s first-time card: the roster count, and whether the team has an event in the next seven days (null when unread)', async () => {
    ctxState.pulse = pulse({ upcoming_week_events: 2 });
    let res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.setup).toEqual({ rosterCount: res.data.players.length, scheduledThisWeek: true });
    ctxState.pulse = pulse({ upcoming_week_events: 0 });
    res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.setup?.scheduledThisWeek).toBe(false);
    ctxState.pulse = pulse({ failed: ['events'] });
    res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.setup?.scheduledThisWeek).toBeNull();
    ctxState.pulse = null;
    res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.setup?.scheduledThisWeek).toBeNull();
  });

  it('CH-13223 a pulse that does not load is pulse: null (the chat still works), never an empty list of findings', async () => {
    ctxState.pulse = null;
    const res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.pulse).toBeNull();
    expect(res.data.noRounds).toBe(false);
    expect(res.data.suggestions.map((s) => s.id)).toEqual(['week']);
  });

  it('greets the coach by first name, and a name that does not read costs only the name', async () => {
    tables.current.golf_coaches = { data: { full_name: 'Maya Reyes' } };
    const named = await load();
    if (named.status !== 'ready') throw new Error('not ready');
    expect(named.data.firstName).toBe('Maya');
    tables.current.golf_coaches = { error: { message: 'boom' } };
    const unnamed = await load();
    if (unnamed.status !== 'ready') throw new Error('not ready');
    expect(unnamed.data.firstName).toBeUndefined();
    expect(logServer).toHaveBeenCalledWith('coachhelm.ask', 'coach name', expect.anything(), 'coachhelm');
    delete tables.current.golf_coaches;
  });

  it('a finding whose screen moved opens it in Clubhouse (Tasks is Team Hub’s tab); one with no Clubhouse screen keeps its text and loses its link', async () => {
    ctxState.pulse = pulse({
      items: [
        { id: 'tasks-overdue', headline: '2 tasks are overdue', evidence: 'e', tone: 'attention', weight: 1, action: { label: 'Open tasks', href: '/golf/dashboard/tasks' } },
        { id: 'prep-1', headline: 'Scouting is due', evidence: 'e', tone: 'neutral', weight: 1, action: { label: 'Open scouting', href: '/golf/dashboard/scouting' } },
      ],
    });
    const res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.pulse?.findings[0]).toMatchObject({ headline: '2 tasks are overdue', link: { label: 'Open tasks', href: '/golf/dashboard/team-hub?tab=tasks' } });
    expect(res.data.pulse?.findings[1]).toMatchObject({ headline: 'Scouting is due', link: null });
  });

  it('CH-13222 a chat list that does not read is its own flag with an empty list, logged, and never "no chats yet"', async () => {
    tables.current.golf_coachhelm_chat_conversations = { error: { message: 'boom' } };
    const res = await load();
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.conversations).toEqual({ list: [], error: true });
    expect(logServer).toHaveBeenCalledWith('coachhelm.ask', 'conversations', expect.anything(), 'coachhelm');
  });

  it('opens the requested conversation: its title and its restored messages', async () => {
    const res = await load({ conversationId: CONV });
    if (res.status !== 'ready') throw new Error('not ready');
    expect(res.data.notFound).toBe(false);
    expect(res.data.thread?.id).toBe(CONV);
    expect(res.data.thread?.title).toBe('Putting inside 6 feet');
    expect(res.data.thread?.messages.map((m) => [m.role, (m.parts[0] as { text?: string }).text])).toEqual([
      ['user', 'Why are we missing short putts?'],
      ['assistant', 'Mostly downhill.'],
    ]);
  });

  it('CH-13320 a conversation that is gone or not the coach\'s (row-level security hides it) is notFound, and a value that is not an id never reaches the database', async () => {
    const gone = await load({ conversationId: '11111111-1111-4111-8111-111111111111' });
    if (gone.status !== 'ready') throw new Error('not ready');
    expect(gone.data.notFound).toBe(true);
    expect(gone.data.thread).toBeNull();

    const seen: string[] = [];
    tables.current.golf_coachhelm_chat_conversations = (filters) => {
      seen.push(filters.map(([k]) => k).join(','));
      return { data: [] };
    };
    const junk = await load({ conversationId: 'not-an-id' });
    if (junk.status !== 'ready') throw new Error('not ready');
    expect(junk.data.notFound).toBe(true);
    expect(seen.every((s) => !s.includes('eq'))).toBe(true);
  });

  it('CH-13224 a conversation whose read fails, or whose messages fail, is threadFailed and never an empty thread', async () => {
    const orig = tables.current.golf_coachhelm_chat_conversations;
    tables.current.golf_coachhelm_chat_conversations = (filters) => (filters.some(([k]) => k === 'eq') ? { error: { message: 'boom' } } : (orig as (f: typeof filters) => { data?: unknown })(filters));
    const a = await load({ conversationId: CONV });
    if (a.status !== 'ready') throw new Error('not ready');
    expect(a.data.threadFailed).toBe(true);
    expect(a.data.thread).toBeNull();
    expect(a.data.notFound).toBe(false);

    tables.current.golf_coachhelm_chat_conversations = orig!;
    tables.current.golf_coachhelm_chat_messages = { error: { message: 'boom' } };
    const b = await load({ conversationId: CONV });
    if (b.status !== 'ready') throw new Error('not ready');
    expect(b.data.threadFailed).toBe(true);
    expect(b.data.thread).toBeNull();
  });
});

describe('ClubhouseCoachHelmRoute: the Ask sub-tab is the coach\'s alone', () => {
  const coach = { coach: { id: 'c1', organization_id: 'o1' }, player: null };

  it('a coach on ?view=ask gets the Ask inside a Suspense boundary with the Ask skeleton, and the loader gets ?c=', async () => {
    session.current = coach;
    teamOf.current = { role: 'coach', teamId: 't1', coachId: 'c1' };
    askSpy.mockResolvedValue({ status: 'failed' });
    const el = underSwitchFrame(await ClubhouseCoachHelmRoute({ view: 'ask', c: 'abc' })) as ReactElement<{ fallback: ReactElement; children: ReactElement<{ conversationId?: string }> }>;
    expect(el.props.fallback.type).toBe(AskSkeleton);
    const child = el.props.children;
    expect(child.props.conversationId).toBe('abc');
    const out = (await (child.type as (p: unknown) => Promise<ReactElement<{ load: unknown }>>)(child.props)) as ReactElement<{ load: unknown }>;
    expect(askSpy).toHaveBeenCalledWith({ conversationId: 'abc' });
    expect(out.props.load).toEqual({ status: 'failed' });
    expect(loadCoachCoachHelm).not.toHaveBeenCalled();
    // CH13-20: Ask is read only once CoachHelm is on for this coach.
    expect(gateSpy).toHaveBeenCalledWith('c1', expect.any(String));
  });

});
