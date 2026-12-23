import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Saving a template (PRAC-C13): its minutes are the plan's own, worked out here, and a body that can't be read is never stored. */
const inserted: Array<Record<string, unknown>> = [];
let refused: { code: string; message: string } | null = null;
/** What a look at the team's items asks for, and what it finds. */
const looked: Array<[string, unknown[]]> = [];
let holder: { id: string; kind: string } | null = null;
let lookFails: { message: string } | null = null;
const look = () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'ilike', 'is', 'limit']) chain[m] = (...args: unknown[]) => (looked.push([m, args]), chain);
  chain.maybeSingle = async () => (lookFails ? { data: null, error: lookFails } : { data: holder, error: null });
  return chain;
};
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({ select: (...a: unknown[]) => (look().select as (...x: unknown[]) => unknown)(...a), update: () => ({ eq: () => ({ eq: () => ({ select: async () => (refused ? { data: null, error: refused } : { data: [{ id: 't9' }], error: null }) }) }) }), insert: (row: Record<string, unknown>) => (inserted.push(row), { select: () => ({ single: async () => (refused ? { data: null, error: refused } : { data: { id: 't9' }, error: null }) }) }) }),
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
  }),
}));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));

import { logServerError } from '@/lib/server-error-logger';
import { parsePlanBody } from '@/lib/coachhelm/v3/practice-plan/model';
import { renamePracticeTemplate, savePracticeTemplate } from '../practice-library';

const block = (id: string, len: number) => ({ id, kind: 'team', title: id, len, coach: null, note: '', place: 'Range', drill: null });
const body = { v: 2, focus: '', notes: '', place: 'Lakeside', arrivalBufferMin: 15, bring: [], players: [], groups: [], variants: { main: { blocks: [block('a', 25), block('b', 40)] }, rain: null } };
const save = (over: Record<string, unknown>) => savePracticeTemplate({ teamId: 't1', name: 'Short game', kind: 'session', body, ...over } as never);

beforeEach(() => {
  inserted.length = 0;
  refused = null;
  looked.length = 0;
  holder = null;
  lookFails = null;
});

/** A plan as a coach makes it: players, groups, coaches on blocks and stations, tee times, a qualifier, own work and a rain plan. */
const peopled = {
  ...body,
  players: ['p1', 'p2'],
  groups: [
    { id: 'g1', name: 'Group A', players: ['p1'], savedGroupId: 's1' },
    { id: 'g2', name: 'Group B', players: ['p2'], savedGroupId: null },
  ],
  variants: {
    main: {
      blocks: [
        { ...block('a', 25), coach: 'c1' },
        { id: 's', kind: 'stations', title: 'Stations', len: 40, coach: 'c1', note: '', groupIds: ['g1', 'g2'], turnMin: 20, moveMin: 0, turns: 2, grid: null, stations: [{ id: 'x', place: 'Range', drill: null, coach: 'c2', note: '' }, { id: 'y', place: 'Green', drill: null, coach: null, note: '' }] },
        { id: 'c', kind: 'course', title: 'Nine holes', len: 60, coach: null, note: '', holeFrom: 1, holeTo: 9, format: 'stroke', pairings: [{ teeMin: 0, players: ['p1', 'p2'] }], qualifierId: 'q1' },
        { id: 'o', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { p1: 'Bunker shots' } },
      ],
    },
    rain: { blocks: [{ ...block('r', 30), coach: 'c1' }] },
  },
};

describe('savePracticeTemplate', () => {
  it('stores the minutes the body adds up to, whatever was sent', async () => {
    expect(await save({ minutes: 999 })).toEqual({ success: true, id: 't9' });
    expect(inserted[0]).toMatchObject({ minutes: 65, name: 'Short game', team_id: 't1', kind: 'session', created_by: 'u1' });
  });
  it('refuses a body it can’t read, and one with no name, and stores nothing', async () => {
    expect((await save({ body: { v: 1, blocks: [] } })).success).toBe(false);
    expect((await save({ name: '   ' })).success).toBe(false);
    expect(inserted).toEqual([]);
  });
  it('saves a plan with players as a template that holds no person: the table refuses one that does', async () => {
    expect(await save({ body: peopled })).toEqual({ success: true, id: 't9' });
    const sent = inserted[0]!.body as { players: unknown[]; groups: Array<{ name: string; players: unknown[] }>; variants: { main: { blocks: Array<Record<string, unknown>> }; rain: unknown } };
    expect(JSON.stringify(sent)).not.toMatch(/"(p1|p2|c1|c2|q1)"/);
    expect(sent.players).toEqual([]);
    expect(sent.groups.map((g) => [g.name, g.players])).toEqual([['Group A', []], ['Group B', []]]);
    expect(sent.variants.rain).toBeNull();
    const [team, stations, course, own] = sent.variants.main.blocks;
    expect(team).toMatchObject({ title: 'a', coach: null });
    expect(stations).toMatchObject({ coach: null, groupIds: ['g1', 'g2'], stations: [{ place: 'Range', coach: null }, { place: 'Green', coach: null }] });
    expect(course).toMatchObject({ pairings: [], qualifierId: null, format: 'stroke' });
    expect(own).toMatchObject({ title: 'Own work', lines: {} });
    expect(parsePlanBody(sent)).toEqual(sent);
  });
  it('says when the team already has a template with that name', async () => {
    refused = { code: '23505', message: 'duplicate key value violates unique constraint "golf_practice_templates_team_kind_name_uniq"' };
    const taken = { success: false, error: 'You already have a template with that name.', code: 'CH-17112' };
    expect(await save({})).toMatchObject(taken);
    expect(await renamePracticeTemplate({ teamId: 't1', templateId: 't9', name: 'Short game' })).toMatchObject(taken);
  });
  it('names the template that has the name, so the message can offer it (PRAC-C37)', async () => {
    refused = { code: '23505', message: 'duplicate key value violates unique constraint' };
    holder = { id: 't4', kind: 'session' };
    expect(await save({ name: '50% game' })).toMatchObject({ success: false, existingId: 't4' });
    // Whatever its case, and a % in a name is a %.
    expect(looked).toContainEqual(['ilike', ['name', '50\\% game']]);
    expect(looked).toContainEqual(['eq', ['kind', 'session']]);
    expect(await renamePracticeTemplate({ teamId: 't1', templateId: 't9', name: 'Short game' })).toMatchObject({ success: false, existingId: 't4' });
  });
  it('a rename whose own row can’t be read still says the name is taken, and the failed read is reported', async () => {
    refused = { code: '23505', message: 'duplicate key value violates unique constraint' };
    lookFails = { message: 'the kind did not read' };
    const answer = await renamePracticeTemplate({ teamId: 't1', templateId: 't9', name: 'Short game' });
    expect(answer).toEqual({ success: false, error: 'You already have a template with that name.', code: 'CH-17112' });
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('the kind did not read'), expect.objectContaining({ action: 'practiceLibrary.rename' }), 'warning');
  });
  it('says how long a template can be, and sends nothing, for a plan with no blocks or one over 6 hours', async () => {
    for (const blocks of [[], [block('a', 200), block('b', 165)]]) {
      expect(await save({ body: { ...body, variants: { main: { blocks }, rain: null } } })).toMatchObject({ success: false, error: 'A template runs 5 minutes to 6 hours. Change the plan’s length, then save it.' });
    }
    expect(inserted).toEqual([]);
  });
});
