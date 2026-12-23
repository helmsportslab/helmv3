import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * What the search's two lists read as it opens (SET-C67, SET-C68): events say when one of their two lists is missing, and
 * an inactive player is read with the others and says so.
 */

vi.mock('server-only', () => ({}));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../../lib/track-server', () => ({ chLogServer: logServer }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForCoach: vi.fn(async () => ({ effectivelyEnabled: false })) }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { createClient } from '@/lib/supabase/server';
import { loadPaletteEvents, loadPalettePeople } from '../shell';

const timeout = { code: '57014', message: 'canceling statement due to statement timeout' };
const TOURNAMENT = { id: 'e1', name: 'Fall Classic', start_date: '2026-10-02' };

beforeEach(() => logServer.mockClear());
afterEach(() => {
  tables.current = {};
});

describe('the events the search can find', () => {
  it('both lists answering is the whole of it', async () => {
    tables.current = { golf_tournaments: { data: [TOURNAMENT] }, golf_qualifiers: { data: [{ id: 'q1', name: 'Spot five', start_date: null }] } };
    expect(await loadPaletteEvents(await createClient(), 't1')).toEqual({
      list: [
        { id: 'e1', name: 'Fall Classic', kind: 'tournament', date: '2026-10-02' },
        { id: 'q1', name: 'Spot five', kind: 'qualifier', date: null },
      ],
      whole: true,
    });
  });

  it('one list failing keeps the other and says it is not whole', async () => {
    tables.current = { golf_tournaments: { data: [TOURNAMENT] }, golf_qualifiers: { error: timeout } };
    const read = await loadPaletteEvents(await createClient(), 't1');
    expect(read?.whole).toBe(false);
    expect(read?.list.map((e) => e.id)).toEqual(['e1']);
    expect(logServer).toHaveBeenCalledWith('shell', 'paletteEvents', timeout, 'qualifiers');
  });

  it('both failing is no answer at all', async () => {
    tables.current = { golf_tournaments: { error: timeout }, golf_qualifiers: { error: timeout } };
    expect(await loadPaletteEvents(await createClient(), 't1')).toBeNull();
  });
});

describe('the players the search can find', () => {
  it('an inactive player is found and labelled; an active one carries no label', async () => {
    tables.current = {
      golf_team_members: {
        data: [
          { status: 'active', player: { id: 'p1', first_name: 'Ana', last_name: 'Reyes' } },
          { status: 'inactive', player: { id: 'p2', first_name: 'Bo', last_name: 'Lund' } },
        ],
      },
    };
    expect(await loadPalettePeople(await createClient(), 't1')).toEqual([
      { id: 'p1', name: 'Ana Reyes' },
      { id: 'p2', name: 'Bo Lund', detail: 'Inactive' },
    ]);
  });

  it('a failed read is null, never an empty team', async () => {
    tables.current = { golf_team_members: { error: timeout } };
    expect(await loadPalettePeople(await createClient(), 't1')).toBeNull();
  });
});
