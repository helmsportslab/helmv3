import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { fakeServer, type ChFakeTables } from '../../__tests__/supabase-fake';

/** CAL-C32: what Coach Home asks for when no term covers today. */
vi.mock('../../lib/track', () => ({ chReport: vi.fn() }));

import { loadScheduleCoverage } from '../class-day';

const IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
const rows = (semester: string | null, players: string[], each: number) => players.flatMap((player_id) => Array.from({ length: each }, () => ({ player_id, semester })));
const read = async (tables: ChFakeTables, today = '2026-12-22') => {
  const sb = await fakeServer({ current: tables }).createClient();
  return loadScheduleCoverage(sb as unknown as SupabaseClient, 't1', IDS, today);
};
const classes = { data: [...rows('Fall 2026', ['p1', 'p2', 'p3', 'p4', 'p5'], 8), ...rows('Spring 2027', ['p1', 'p6'], 2), ...rows(null, ['p2'], 1)] };
const spring = { id: 's', label: 'Spring 2027', classes_start: '2027-01-11', classes_end: '2027-05-01', exams_end: '2027-05-08', time_zone: 'America/New_York' };

describe('loadScheduleCoverage', () => {
  it('on Dec 22, with 40 fall classes and 5 for spring, the term to date is spring, counted by its own players', async () => {
    expect(await read({ golf_player_classes: classes, golf_team_terms: { data: [] } })).toEqual({ players: 6, label: 'Spring 2027', inLabel: 3 });
  });

  it('asks for nothing once that term is saved', async () => {
    expect(await read({ golf_player_classes: classes, golf_team_terms: { data: [spring] } })).toEqual({ players: 6, label: null, inLabel: 0 });
  });

  it('asks for nothing when the saved terms can’t be read, so a saved term is never asked for again', async () => {
    expect(await read({ golf_player_classes: classes, golf_team_terms: { error: { message: 'boom' } } })).toMatchObject({ label: null });
  });
});
