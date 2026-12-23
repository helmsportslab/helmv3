// @vitest-environment node
import { createElement } from 'react';
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shotsAnswer } from '../data/__tests__/sg-shots-fake';

/**
 * HOME-C2 (home-01): Home used to send nothing but grey blocks until its slowest read, the rounds with their holes and shots, had
 * answered. The page itself, streamed with the rounds held open: the greeting, Up next and This week are already in it, and the
 * board takes their place once the rounds land.
 */

const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables, gate: undefined as ((t: string) => Promise<void>) | undefined }));
const who = vi.hoisted(() => ({ role: 'coach' as 'coach' | 'player' }));
vi.mock('../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/golf/dashboard',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/auth/session', () => ({
  getGolfSessionProfile: async () =>
    who.role === 'coach'
      ? { userId: 'u1', coach: { id: 'c1', organization_id: 'o1', full_name: 'Dana Whitfield' }, player: null }
      : { userId: 'u2', coach: null, player: { id: 'p1', first_name: 'Ada' } },
}));
vi.mock('@/lib/auth/get-golf-dashboard-role', () => ({ getGolfDashboardRole: async () => who.role }));
vi.mock('@/lib/golf/dashboard-request-cache', () => ({ resolveCoachActiveTeamForRequest: async () => ({ status: 'ok', teamId: 't1' }) }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: async () => ({ role: 'player', teamId: 't1', playerId: 'p1' }) }));
vi.mock('../lib/phone-hint', () => ({ marksHint: async () => [] }));
vi.mock('../data/live-rounds', () => ({
  loadLiveRounds: async () => ({ rounds: [], at: 0 }),
  loadPlayerLive: async () => undefined,
}));
vi.mock('../data/practice-home', () => ({ loadCoachPracticeHome: async () => ({ status: 'unavailable' }), loadPlayerPracticeHome: async () => ({ status: 'unavailable' }) }));

import GolfDashboardPage from '@/app/golf/(dashboard)/dashboard/page';
import { startHome } from '../data/home-first';

const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const rounds = () =>
  Array.from({ length: 12 }, (_, i) => ({
    id: `r${i}`, player_id: i % 2 ? 'p1' : 'p2', round_date: day(i + 1), total_score: 74 + (i % 5), score_to_par: 2 + (i % 5), front_nine: 37, back_nine: 37 + (i % 5), holes_played: 18,
    round_type: 'tournament', course_name: 'Pines', tees_played: 'White', total_putts: 31, total_gir: 10, total_gir_possible: 18, strokes_gained_total: 0.5,
  }));

function base(): import('./supabase-fake').ChFakeTables {
  const all = rounds();
  const start = new Date(Date.now() + 3_600_000);
  return {
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_team_members: (filters) =>
      filters.some(([op, args]) => op === 'eq' && args[0] === 'player_id')
        ? { data: { joined_at: day(200) } }
        : { data: [{ player: { id: 'p1', first_name: 'Ada', last_name: 'Lin', graduation_year: 2027 } }, { player: { id: 'p2', first_name: 'Bo', last_name: 'Ray', graduation_year: 2028 } }] },
    golf_conversations: { data: [{ id: 'chat' }] },
    golf_events: { data: [{ id: 'e1', title: 'Short game block', event_type: 'practice', start_time: start.toISOString(), end_time: new Date(start.getTime() + 7_200_000).toISOString(), all_day: false }] },
    golf_event_attendance: { data: [{ id: 'a1', event_id: 'e1', player_id: 'p1', status: 'accepted' }] },
    golf_rounds: { data: all },
    golf_holes: { data: [] },
    golf_round_stats_cache: { data: [] },
    golf_pga_standards: { data: [] },
    golf_players: { data: { handicap_index: 3.1, handicap: null } },
    golf_teams: { data: { gender: 'men', created_by: 'c1', organization_id: 'o1' } },
    golf_coaches: { data: [{ id: 'c1', user_id: 'u1' }] },
    golf_shots: shotsAnswer(all.map((r) => r.id)),
  };
}

/** The page's own stream: what has arrived so far, and the rest once the rounds are let go. */
async function streamed() {
  let letGo!: () => void;
  const held = new Promise<void>((r) => (letGo = r));
  tables.gate = (t) => (t === 'golf_rounds' ? held : Promise.resolve());
  const page = await GolfDashboardPage({ searchParams: Promise.resolve({}) });
  const reader = (await renderToReadableStream(createElement('div', null, page), { onError: () => {} })).getReader();
  const text = new TextDecoder();
  // Everything that arrives while the rounds are held: up to the first read that has nothing for it.
  let early = '';
  let next = reader.read();
  for (;;) {
    const part = await Promise.race([next, new Promise<null>((r) => setTimeout(() => r(null), 100))]);
    if (!part || part.done) break;
    early += text.decode(part.value, { stream: true });
    next = reader.read();
  }
  letGo();
  let rest = '';
  for (let part = await next; !part.done; part = await reader.read()) rest += text.decode(part.value, { stream: true });
  return { early, rest };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T16:00:00Z'));
  tables.current = base();
});
afterEach(() => {
  tables.gate = undefined;
  vi.useRealTimers();
});

describe('Home shows its top before the rounds have answered (HOME-C2)', () => {
  it('coach: the greeting, Up next and This week come first, then the board', async () => {
    who.role = 'coach';
    const { early, rest } = await streamed();
    expect(early).toContain('Good afternoon, Dana');
    expect(early).toContain('Short game block');
    expect(early).toContain('This week');
    expect(early).toContain('data-tile="scoring"');
    expect(early).toContain('aria-busy="true"');
    expect(early).toContain('/golf/dashboard/messages?conversation=chat');
    expect(early).not.toContain('Pines');
    expect(rest).toContain('Pines');
    expect(rest).toContain('Good afternoon, Dana');
  });

  it('player: the same, with their own actions', async () => {
    who.role = 'player';
    const { early, rest } = await streamed();
    expect(early).toContain('Good afternoon, Ada');
    expect(early).toContain('Short game block');
    expect(early).toContain('Message coach');
    expect(early).toContain('New round');
    expect(early).not.toContain('Pines');
    expect(rest).toContain('Pines');
  });

  it('player in their first week: the greeting waits, so a welcome never replaces it', async () => {
    who.role = 'player';
    const members = tables.current.golf_team_members as (f: Array<[string, unknown[]]>) => { data: unknown };
    tables.current = { ...tables.current, golf_team_members: (f) => (f.some(([op, a]) => op === 'eq' && a[0] === 'player_id') ? { data: { joined_at: new Date().toISOString() } } : members(f)) };
    const { early } = await streamed();
    expect(early).toContain('Loading Home');
    expect(early).not.toContain('Good afternoon');
  });
});

describe('startHome', () => {
  it('a load that fails before it offers its top fails both, so the route’s error page shows', async () => {
    const { first, full } = startHome(async () => {
      throw new Error('down');
    });
    await expect(first).rejects.toThrow('down');
    await expect(full).rejects.toThrow('down');
  });

  it('a load that fails after its top still shows the top', async () => {
    const { first, full } = startHome<string>(async (onFirst) => {
      onFirst(Promise.resolve(null));
      await Promise.resolve();
      throw new Error('late');
    });
    await expect(first).resolves.toBeNull();
    await expect(full).rejects.toThrow('late');
  });
});
