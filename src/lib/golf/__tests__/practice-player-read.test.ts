import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { isFunctionMissing, playerVersionBody, readPlayerLive } from '../practice-player-read';

/**
 * Staging walkthrough, 2 Dec 2026: with the app deployed before 20261201090000, the player functions are missing and every
 * player read "Practice isn't on yet". The reads now fall back to the direct versions read (allowed until 090100), cut in
 * TypeScript exactly as golf_practice_plan_player_body cuts it. The fixtures are the stored version and what that SQL function
 * returned for each player on the local stack (copied from data/__tests__/practice-player-projection.test.ts).
 */
const full = {
  v: 2,
  focus: 'Lag',
  notes: 'Water',
  place: 'Lakeside',
  arrivalBufferMin: 15,
  bring: [],
  players: ['me', 'mate', 'other', 'far'],
  groups: [
    { id: 'gA', name: 'A', players: ['other'], savedGroupId: null },
    { id: 'gB', name: 'B', players: ['me', 'mate'], savedGroupId: null },
    { id: 'gC', name: 'C', players: ['far'], savedGroupId: null },
  ],
  variant: 'main',
  blocks: [
    { id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Range', drill: null },
    { id: 's', kind: 'stations', title: 'Rotation', len: 40, coach: null, note: '', stations: [{ id: 's1', place: 'Back', coach: null, drill: null, note: '' }, { id: 's2', place: 'Front', coach: null, drill: null, note: '' }, { id: 's3', place: 'Chip', coach: null, drill: null, note: '' }], groupIds: ['gA', 'gB'], turnMin: 15, moveMin: 5, turns: 2, grid: null },
    { id: 'x', kind: 'stations', title: 'Set', len: 30, coach: null, note: '', stations: [{ id: 'x1', place: 'Tee', coach: null, drill: null, note: '' }, { id: 'x2', place: 'Fairway', coach: null, drill: null, note: '' }], groupIds: ['gA', 'gC'], turnMin: 15, moveMin: 0, turns: 2, grid: [['gA', 'gC'], ['gC', 'gA']] },
    { id: 'c', kind: 'course', title: 'Nine', len: 90, coach: null, note: '', holeFrom: 1, holeTo: 9, format: 'stroke', pairings: [{ teeMin: 0, players: ['other', 'far'] }, { teeMin: 10, players: ['me', 'mate'] }], qualifierId: null },
    { id: 'o', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range' },
  ],
  title: 'Thursday practice',
  drills: {},
};
const forMe = {
  ...full,
  players: ['me'],
  groups: [
    { id: '_1', name: '', players: [], savedGroupId: null },
    { id: 'gB', name: 'B', players: ['me', 'mate'], savedGroupId: null },
    { id: '_3', name: '', players: [], savedGroupId: null },
  ],
  blocks: [
    full.blocks[0],
    { ...full.blocks[1], stations: [full.blocks[1]!.stations![1], full.blocks[1]!.stations![2]], groupIds: ['gB'], grid: [['gB', ''], ['', 'gB']] },
    { ...full.blocks[2], stations: [], groupIds: [], grid: [[], []] },
    { ...full.blocks[3], pairings: [{ teeMin: 0, players: [] }, { teeMin: 10, players: ['me', 'mate'] }] },
    { ...full.blocks[4], lines: {} },
  ],
};
const forFar = {
  ...full,
  players: ['far'],
  groups: [
    { id: '_1', name: '', players: [], savedGroupId: null },
    { id: '_2', name: '', players: [], savedGroupId: null },
    { id: 'gC', name: 'C', players: ['far'], savedGroupId: null },
  ],
  blocks: [
    full.blocks[0],
    { ...full.blocks[1], stations: [], groupIds: [], grid: [[], []] },
    { ...full.blocks[2], groupIds: ['gC'], grid: [['', 'gC'], ['gC', '']] },
    { ...full.blocks[3], pairings: [{ teeMin: 0, players: ['other', 'far'] }, { teeMin: 10, players: [] }] },
    { ...full.blocks[4], lines: {} },
  ],
};

describe('playerVersionBody: the SQL cut, in TypeScript', () => {
  it('matches golf_practice_plan_player_body for each player', () => {
    expect(playerVersionBody(full, 'me')).toEqual(forMe);
    expect(playerVersionBody(full, 'far')).toEqual(forFar);
  });
  it('drops why, coach_why and every Own work line, and names no one outside the caller’s group', () => {
    const withSecrets = { ...full, why: { w: 'x' }, coach_why: { w: 'secret-why' }, lines: { other: 'x' }, blocks: full.blocks.map((b) => (b.kind === 'own' ? { ...b, lines: { other: 'secret-line', me: 'mine' }, why: 'secret-why' } : { ...b, why: 'secret-why' })) };
    const cut = JSON.stringify(playerVersionBody(withSecrets, 'me'));
    expect(cut).not.toMatch(/secret|other|far/);
  });
  it('a player in no group gets every group as a stub and no stations', () => {
    const cut = playerVersionBody({ ...full, players: [...full.players, 'loose'] }, 'loose') as { groups: unknown[]; players: string[]; blocks: Array<{ stations?: unknown[] }> };
    expect(cut.players).toEqual(['loose']);
    expect(JSON.stringify(cut.groups)).not.toMatch(/"(me|mate|other|far)"/);
    expect(cut.blocks[1]!.stations).toEqual([]);
  });
});

/** A stand-in client: the function is answered by `rpcAnswer`; the versions table by `rows`, recording each read and filter. */
function client(rpcAnswer: { data: unknown; error: { code?: string; message: string } | null }, rows: Array<Record<string, unknown>>) {
  const reads: Array<{ table: string; eq: Record<string, unknown> }> = [];
  const from = (table: string) => {
    const eq: Record<string, unknown> = {};
    const chain = {
      select: () => chain,
      eq: (k: string, v: unknown) => ((eq[k] = v), chain),
      order: () => chain,
      limit: () => {
        reads.push({ table, eq });
        return Promise.resolve({ data: rows.filter((r) => Object.entries(eq).every(([k, v]) => r[k] === v)), error: null });
      },
    };
    return chain;
  };
  const rpc = () => Promise.resolve(rpcAnswer);
  return { sb: { from, rpc } as unknown as SupabaseClient<Database>, reads };
}

const missing = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
const version = (over: Record<string, unknown>) => ({ plan_id: 'plan-1', version: 1, title: 'Thursday', kind: 'event', event_id: 'ev-1', team_id: 't-1', is_live: true, published_at: '2026-12-03T00:00:00Z', for_player_id: null, body: full, ...over });

describe('readPlayerLive', () => {
  it('uses the player function when it is there, and never reads the versions table', async () => {
    const { sb, reads } = client({ data: [{ plan_id: 'plan-1' }], error: null }, [version({})]);
    expect(await readPlayerLive(sb, { teamId: 't-1' }, 'me')).toEqual({ data: [{ plan_id: 'plan-1' }], error: null });
    expect(reads).toEqual([]);
  });
  it('passes any other error through (a missing table still reads as not on)', async () => {
    const { sb, reads } = client({ data: null, error: { code: 'PGRST205', message: 'no table' } }, [version({})]);
    expect((await readPlayerLive(sb, { planId: 'plan-1' }, 'me')).error?.code).toBe('PGRST205');
    expect(reads).toEqual([]);
  });
  it('falls back to the live versions while the function is missing (PGRST202, 42883), cut for the caller', async () => {
    for (const code of ['PGRST202', '42883']) {
      const { sb, reads } = client({ data: null, error: { code, message: 'missing' } }, [version({}), version({ plan_id: 'plan-2', is_live: false }), version({ plan_id: 'plan-3', team_id: 't-2' })]);
      const res = await readPlayerLive(sb, { teamId: 't-1' }, 'me');
      expect(res.error).toBeNull();
      expect(reads).toEqual([{ table: 'golf_practice_plan_versions', eq: { is_live: true, team_id: 't-1' } }]);
      const data = res.data as Array<Record<string, unknown>>;
      expect(data.map((r) => r.plan_id)).toEqual(['plan-1']);
      expect(data[0]!.body).toEqual(forMe);
      expect(JSON.stringify(data)).not.toMatch(/other|far|for_player_id/);
    }
  });
  it('one plan by id; an old make-up plan is never returned, not even to the player it was for', async () => {
    const rows = [version({ plan_id: 'mk-1', kind: 'makeup', for_player_id: 'me' })];
    const mine = client(missing, rows);
    expect((await readPlayerLive(mine.sb, { planId: 'mk-1' }, 'me')).data).toEqual([]);
    expect(mine.reads[0]!.eq).toEqual({ is_live: true, plan_id: 'mk-1' });
  });
  it('names a missing function only', () => {
    expect(['PGRST202', '42883'].every(isFunctionMissing)).toBe(true);
    expect(['PGRST205', '42P01', '42703', '', null, undefined].some(isFunctionMissing)).toBe(false);
  });
});
