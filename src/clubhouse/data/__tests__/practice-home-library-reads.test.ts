import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Practice home and library reads (audit and owner rules, 1 Dec 2026). A stand-in for Supabase (supabase-fake), not a database
 * test; synthetic ids only.
 * - A player's Practice reads their own team's live plans, and a coming plan is on the page however many were published since.
 * - Home says how many plans it read of how many there are, and a past plan opens as a record, never the builder (R17).
 * - A drill's "used in" is counted by the database, each plan once.
 * - A plan's archived drill still has its name in the builder's bank, and is never offered to pick (R8).
 * - The builder's helper follows CoachHelm's own switch (GAP row 18).
 */

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
const ctx = vi.hoisted(() => ({ current: null as null | Record<string, unknown> }));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn(async () => ctx.current), loadActiveRosterResult: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/practice-reads', () => ({ getTeamStrokesGained: vi.fn(async () => null) }));
vi.mock('../team-sg', () => ({ loadTeamStrokesGained: vi.fn() }));
const gate = vi.hoisted(() => ({ on: true, calls: [] as string[] }));
vi.mock('@/lib/coachhelm/core/gate', () => ({
  isCoachHelmEnabledForCoach: vi.fn(async (id: string) => {
    gate.calls.push(id);
    return { effectivelyEnabled: gate.on };
  }),
}));
const mine = vi.hoisted(() => ({ planIds: [] as string[] }));
vi.mock('../practice-plan', () => ({
  editedAfterPublish: () => false,
  loadPlayerPractice: vi.fn(async (planId: string) => {
    mine.planIds.push(planId);
    return { status: 'ready', data: { title: 'Thursday', when: '2:00 to 5:00 PM', context: 'Thursday', focus: '', group: null, stops: [] } };
  }),
}));

import { HOME_PLAN_CAP, loadCoachPracticeHome, loadPlanForBuilder, loadPlayerPracticeHome, PLAYER_PAST_CAP } from '../practice-home';
import { loadDrill } from '../practice-library';

type Filters = Array<[string, unknown[]]>;
const has = (f: Filters, method: string, ...args: unknown[]) => f.some(([k, a]) => k === method && args.every((x, i) => JSON.stringify(a[i]) === JSON.stringify(x)));

// Tuesday 1 Dec 2026, 9 AM in New York.
const NOW = new Date('2026-12-01T14:00:00Z');
const event = (id: string, start: string, end: string) => ({ id, title: 'Practice', start_time: start, end_time: end, location: 'Lakeside', all_day: false, status: null, cancelled_at: null });
const base = { golf_teams: { data: { name: 'Varsity', organization_id: 'o1' } }, golf_team_settings: { data: { timezone: 'America/New_York' } }, golf_team_members: { data: [] } };

beforeEach(() => {
  ctx.current = null;
  gate.on = true;
  gate.calls.length = 0;
  mine.planIds.length = 0;
});

describe('a player’s Practice', () => {
  // Thursday's plan was published weeks ago; 60 other plans have been published since.
  const thursday = event('e-thu', '2026-12-03T19:00:00Z', '2026-12-03T22:00:00Z');
  const old = Array.from({ length: PLAYER_PAST_CAP }, (_, i) => ({ plan_id: `p-old-${i}`, version: 1, title: `Old ${i}`, event_id: `e-old-${i}`, body: null, published_at: '2026-11-30T12:00:00Z' }));
  const reads: Filters[] = [];

  const thursdayRow = { plan_id: 'p-thu', version: 2, title: 'Thursday practice', event_id: 'e-thu', body: null, published_at: '2026-11-10T12:00:00Z' };
  const rpcArgs: unknown[] = [];
  function setTables() {
    reads.length = 0;
    rpcArgs.length = 0;
    tables.current = {
      ...base,
      // Players can't select the versions table once 20261201090100 applies (#2710): any read of it here is a failure.
      golf_practice_plan_versions: (f) => {
        reads.push(f);
        return { data: [] };
      },
      // The player function answers newest first, so Thursday's plan, published weeks ago, comes after the 60 newer ones.
      'rpc:golf_practice_plan_player_live': (f) => {
        rpcArgs.push(f.find(([k]) => k === 'args')?.[1][0]);
        return { data: [...old, thursdayRow] };
      },
      golf_events: (f) => (has(f, 'in', 'id') ? { data: (f.find(([k]) => k === 'in')![1][1] as string[]).map((id) => event(id, '2026-11-20T19:00:00Z', '2026-11-20T21:00:00Z')) } : { data: [thursday] }),
    };
  }

  it('reads only their team’s live plans, through the player function and never the versions table', async () => {
    setTables();
    const load = await loadPlayerPracticeHome('t1', 'me', NOW);
    expect(load.status).toBe('ready');
    expect(rpcArgs).toEqual([{ p_team_id: 't1' }]);
    expect(reads).toEqual([]);
  });

  it('leads with the coming plan even when 60 newer plans were published', async () => {
    setTables();
    const load = await loadPlayerPracticeHome('t1', 'me', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(mine.planIds).toEqual(['p-thu']);
    expect(load.data.next?.planHref).toBe('/golf/dashboard/practice/plan/p-thu');
    expect(load.data.past).toHaveLength(PLAYER_PAST_CAP);
    expect(load.data.week.find((t) => t.key === '2026-12-03')!.items).toHaveLength(1);
  });
});

describe('the coach’s Practice', () => {
  const ended = event('e-mon', '2026-11-30T19:00:00Z', '2026-11-30T21:00:00Z');
  const coming = event('e-thu', '2026-12-03T19:00:00Z', '2026-12-03T22:00:00Z');
  const plan = (id: string, eventId: string, status: string) => ({ id, title: id, status, event_id: eventId, version: 1, published_version: status === 'published' ? 1 : null, edited_after_publish: false, updated_at: '2026-11-29T12:00:00Z', body: null, step: null, team_id: 't1' });

  it('says how many plans it read of how many there are', async () => {
    tables.current = { ...base, golf_practice_plans: { data: [plan('p1', 'e-thu', 'draft')], count: HOME_PLAN_CAP + 30 }, golf_events: { data: [coming] } };
    const load = await loadCoachPracticeHome('t1', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.plansRead).toEqual({ shown: 1, total: HOME_PLAN_CAP + 30 });
  });

  it('opens a past plan as a record, draft or not, and never says it has edits to publish (R17)', async () => {
    tables.current = { ...base, golf_practice_plans: { data: [plan('p-past-draft', 'e-mon', 'draft'), plan('p-next', 'e-thu', 'draft')], count: 2 }, golf_events: { data: [ended, coming] } };
    const load = await loadCoachPracticeHome('t1', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.past.map((r) => [r.id, r.href, r.state])).toEqual([['p-past-draft', '/golf/dashboard/practice/plan/p-past-draft', 'Draft']]);
    expect(load.data.drafts.map((r) => r.href)).toEqual(['/golf/dashboard/practice/plan/p-next/edit']);
    const monday = load.data.week.find((t) => t.key === '2026-11-30')!.items[0]!;
    expect(monday.href).toBe('/golf/dashboard/practice/plan/p-past-draft');
    // Up next draws the strip's clock ends.
    expect(load.data.upNext?.from).toBe('2:00 PM');
  });

  it('says a range across noon with both ends’ AM and PM', async () => {
    const late = event('e-noon', '2026-12-02T16:00:00Z', '2026-12-02T18:00:00Z');
    tables.current = { ...base, golf_practice_plans: { data: [], count: 0 }, golf_events: { data: [late] } };
    const load = await loadCoachPracticeHome('t1', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.upNext?.when).toContain('11:00 AM to 1:00 PM');
  });

  // O-2: a plan can run at its own time while its calendar event stays put. Up next goes by when the plan runs.
  it('keeps a plan in Up next until its own time ends, even after its calendar event has ended', async () => {
    // The event ran 7 to 8 AM today and is over at 9 AM; its plan runs 11 AM to noon. Thursday has a later practice.
    const early = event('e-early', '2026-12-01T12:00:00Z', '2026-12-01T13:00:00Z');
    tables.current = {
      ...base,
      golf_practice_plans: { data: [plan('p-late', 'e-early', 'draft')], count: 1 },
      golf_events: { data: [early, coming] },
      'rpc:golf_practice_plan_windows': { data: [{ event_id: 'e-early', starts_at: '2026-12-01T16:00:00Z', ends_at: '2026-12-01T17:00:00Z' }] },
    };
    const load = await loadCoachPracticeHome('t1', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.upNext?.title).toBe('p-late');
    expect(load.data.upNext?.when).toContain('11:00 AM to 12:00 PM');
  });

  it('skips a plan whose own time is already over, even when its calendar event is still to come', async () => {
    // The event runs 2 to 3 PM today; its plan was moved to 7 to 8 AM and is over at 9 AM. Thursday's practice is next.
    const later = event('e-later', '2026-12-01T19:00:00Z', '2026-12-01T20:00:00Z');
    tables.current = {
      ...base,
      golf_practice_plans: { data: [plan('p-moved', 'e-later', 'draft')], count: 1 },
      golf_events: { data: [later, coming] },
      'rpc:golf_practice_plan_windows': { data: [{ event_id: 'e-later', starts_at: '2026-12-01T12:00:00Z', ends_at: '2026-12-01T13:00:00Z' }] },
    };
    const load = await loadCoachPracticeHome('t1', NOW);
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.upNext?.title).not.toBe('p-moved');
    expect(load.data.upNext?.when).toMatch(/^Thu/);
  });
});

describe('a drill', () => {
  it('counts the practices it was used in, once each, and says when it last was (PRAC-C40)', async () => {
    const plans: Filters[] = [];
    tables.current = {
      golf_team_drills: { data: { id: 'd1', name: 'Clock drill', area: 'putting', kind: 'skill', minutes: 20, players: 'pairs', levels: null, setup: '', goal: '', equipment: null, scoring: null, tags: null, media_url: null, archived_at: null } },
      golf_practice_plans: (f) => {
        plans.push(f);
        const shape = JSON.stringify(f.find(([k]) => k === 'contains')![1][1]);
        // p1 names it in a Team block and at a station; p2 at a station in the rain layout.
        if (shape.includes('"main"')) return { data: [{ id: 'p1', event_id: 'e1' }, { id: 'p3', event_id: 'e-next' }] };
        return { data: shape.includes('stations') ? [{ id: 'p2', event_id: 'e2' }, { id: 'p4', event_id: 'e-off' }] : [] };
      },
      golf_events: { data: [event('e1', '2026-11-10T19:00:00Z', '2026-11-10T22:00:00Z'), event('e2', '2026-11-19T19:00:00Z', '2026-11-19T22:00:00Z'), event('e-next', '2026-12-03T19:00:00Z', '2026-12-03T22:00:00Z'), { ...event('e-off', '2026-11-24T19:00:00Z', '2026-11-24T22:00:00Z'), status: 'cancelled' }] },
    };
    const load = await loadDrill('t1', 'd1', NOW);
    if (load.status !== 'ready' || !load.data) throw new Error('expected a drill');
    // Not the one still to come, nor the one called off.
    expect(load.data.usedIn).toBe(2);
    expect(load.data.lastUsed).toBe('Thu, Nov 19');
    expect(plans).toHaveLength(4);
    for (const f of plans) {
      expect(has(f, 'eq', 'team_id', 't1')).toBe(true);
      expect(has(f, 'limit')).toBe(false);
      // A draft is not a practice.
      expect(has(f, 'eq', 'status', 'published')).toBe(true);
    }
  });

  it('is not used yet when only drafts, or practices still to come, have it', async () => {
    tables.current = {
      golf_team_drills: { data: { id: 'd1', name: 'Clock drill', area: 'putting', kind: 'skill', minutes: 20, players: 'pairs', levels: null, setup: '', goal: '', equipment: null, scoring: null, tags: null, media_url: null, archived_at: null } },
      golf_practice_plans: (f) => ({ data: has(f, 'eq', 'status', 'published') ? [] : [{ id: 'p1', event_id: 'e1' }, { id: 'p2', event_id: 'e2' }, { id: 'p3', event_id: 'e3' }] }),
    };
    const load = await loadDrill('t1', 'd1', NOW);
    if (load.status !== 'ready' || !load.data) throw new Error('expected a drill');
    expect(load.data.usedIn).toBe(0);
    expect(load.data.lastUsed).toBeFalsy();
  });

  it('says nothing about use when the plans do not read', async () => {
    tables.current = {
      golf_team_drills: { data: { id: 'd1', name: 'Clock drill', area: 'putting', kind: 'skill', minutes: 20, players: 'pairs', levels: null, setup: '', goal: '', equipment: null, scoring: null, tags: null, media_url: null, archived_at: '2026-11-01T00:00:00Z' } },
      golf_practice_plans: { error: { code: '500', message: 'down' } },
    };
    const load = await loadDrill('t1', 'd1');
    if (load.status !== 'ready' || !load.data) throw new Error('expected a drill');
    expect(load.data.usedIn).toBeNull();
    expect(load.data.archived).toBe(true);
  });
});

describe('the builder’s bank and helper', () => {
  const body = {
    v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: [], groups: [],
    variants: { main: { blocks: [{ id: 'b1', kind: 'team', title: 'Putts', len: 20, coach: null, note: '', place: 'Green', drill: { src: 'team', id: 'd-gone' } }] }, rain: null },
  };
  function setTables() {
    tables.current = {
      ...base,
      golf_practice_plans: { data: { id: 'p1', team_id: 't1', event_id: 'e1', status: 'draft', version: 1, published_version: null, edited_after_publish: false, title: 'Thursday', body, coach_why: {}, step: 'blocks' } },
      golf_events: { data: { id: 'e1', title: 'Practice', start_time: '2026-12-03T19:00:00Z', end_time: '2026-12-03T22:00:00Z', location: 'Lakeside', all_day: false, recurrence_rule: null, parent_event_id: null } },
      golf_team_drills: (f) => (has(f, 'not', 'archived_at', 'is', null) ? { data: [{ id: 'd-gone', name: 'Clock drill', area: 'putting', kind: 'skill', minutes: 20 }] } : { data: [{ id: 'd-on', name: 'Gate drill', area: 'putting', kind: 'skill', minutes: 15 }] }),
      golf_drills: { data: [] },
      golf_coaches: { data: [] },
      golf_documents: { data: null },
    };
  }

  it('names a plan’s archived drill and never offers it to pick (R8)', async () => {
    setTables();
    const load = await loadPlanForBuilder('p1');
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.drills.map((d) => [d.ref, d.source])).toEqual([
      ['team:d-on', 'Your bank'],
      ['team:d-gone', 'Archived'],
    ]);
    expect(load.data.drills[1]!.name).toBe('Clock drill (archived)');
  });

  it('turns the helper off when the coach’s context does not read, without asking the switch', async () => {
    setTables();
    const load = await loadPlanForBuilder('p1');
    if (load.status !== 'ready') throw new Error(load.status);
    expect(load.data.helperOn).toBe(false);
    expect(gate.calls).toEqual([]);
  });

  it('follows CoachHelm’s switch for the coach and team', async () => {
    setTables();
    ctx.current = { team_id: 't1', coach_id: 'c1', team_name: 'Varsity', timezone: 'America/New_York', roster: [] };
    gate.on = false;
    const off = await loadPlanForBuilder('p1');
    if (off.status !== 'ready') throw new Error(off.status);
    expect(off.data.helperOn).toBe(false);
    gate.on = true;
    const on = await loadPlanForBuilder('p1');
    if (on.status !== 'ready') throw new Error(on.status);
    expect(on.data.helperOn).toBe(true);
    expect(gate.calls).toEqual(['c1', 'c1']);
  });
});
