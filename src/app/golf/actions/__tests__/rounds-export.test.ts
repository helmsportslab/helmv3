import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const R1 = '00000000-0000-0000-0000-0000000000a1';
const R2 = '00000000-0000-0000-0000-0000000000a2';
const R3 = '00000000-0000-0000-0000-0000000000a3';

type Row = { round_id: string; hole_number: number; par: number; score: number | null; penalty_strokes?: number | null };
type Err = { message: string; code?: string };
/** A stand-in for golf_holes: what the caller's policies let through, and the filters each read asked for. No network. */
const state = vi.hoisted(() => ({
  user: { id: 'u1' } as { id: string } | null,
  holes: [] as Row[],
  /** golf_rounds and the tournament links, as their reads answer. */
  rounds: [] as Array<Record<string, unknown> & { id: string }>,
  links: [] as Array<Record<string, unknown> & { round_id: string }>,
  errors: {} as Record<string, Err>,
  asked: [] as Array<{ table: string; ids: string[] }>,
}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn(), logServerException: vi.fn() }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: (table: string) => {
      let ids: string[] = [];
      const q = {
        select: () => q,
        in: (_c: string, v: string[]) => {
          ids = v;
          state.asked.push({ table, ids: v });
          return q;
        },
        // golf_rounds and the links are awaited as they are; golf_holes is read a page at a time.
        then: (done: (r: unknown) => unknown) =>
          Promise.resolve(
            state.errors[table]
              ? { data: null, error: state.errors[table] }
              : { data: table === 'golf_rounds' ? state.rounds.filter((r) => ids.includes(r.id)) : state.links.filter((l) => ids.includes(l.round_id)), error: null },
          ).then(done),
        order: () => q,
        range: async (from: number, to: number) =>
          state.errors.golf_holes ? { data: null, error: state.errors.golf_holes } : { data: state.holes.filter((h) => ids.includes(h.round_id)).slice(from, to + 1), error: null },
      };
      return q;
    },
  }),
}));

const { readRoundHolesForExport } = await import('../rounds-export');

beforeEach(() => {
  state.user = { id: 'u1' };
  state.holes = [];
  state.rounds = [];
  state.links = [];
  state.errors = {};
  state.asked = [];
});

/** Launch readiness F-02: the holes behind an export of rounds, read with the caller's own client (row-level security decides). */
describe('readRoundHolesForExport', () => {
  it('reads the holes of the rounds asked for, grouped by round', async () => {
    state.holes = [
      { round_id: R1, hole_number: 1, par: 4, score: 5, penalty_strokes: 1 },
      { round_id: R1, hole_number: 2, par: 3, score: 3, penalty_strokes: 0 },
      { round_id: R2, hole_number: 1, par: 5, score: null, penalty_strokes: null },
    ];
    const res = await readRoundHolesForExport([R1, R2, R1]);
    expect(res).toEqual({
      success: true,
      data: {
        [R1]: [
          { n: 1, par: 4, score: 5, penalties: 1 },
          { n: 2, par: 3, score: 3, penalties: 0 },
        ],
        [R2]: [{ n: 1, par: 5, score: null, penalties: null }],
      },
      details: {},
    });
    // The holes, the rounds and their tournament links, each id once.
    expect(state.asked.map((a) => a.table).sort()).toEqual(['golf_holes', 'golf_rounds', 'golf_tournament_player_rounds']);
    for (const a of state.asked) expect(a.ids).toEqual([R1, R2]);
  });

  it('reads each round’s event and strokes gained; a tournament wins over the qualifier (RND-C41)', async () => {
    const sg = { strokes_gained_total: -1.2, strokes_gained_tee: 0.4, strokes_gained_approach: -1.1, strokes_gained_around_green: null, strokes_gained_putting: -0.5 };
    const none = { strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null };
    state.rounds = [
      { id: R1, qualifier_round_number: 3, qualifier: { name: 'Fall qualifier' }, ...sg },
      { id: R2, qualifier_round_number: 2, qualifier: { name: 'Fall qualifier' }, ...none },
      { id: R3, qualifier_round_number: null, qualifier: null, ...none },
    ];
    state.links = [{ round_id: R1, tround: { round_number: 1, t: { name: 'Fall Invitational' } } }];
    const res = await readRoundHolesForExport([R1, R2, R3]);
    const empty = { total: null, tee: null, approach: null, around: null, putting: null };
    expect(res.success && res.details).toEqual({
      [R1]: { event: 'Fall Invitational', eventRound: 1, sg: { total: -1.2, tee: 0.4, approach: -1.1, around: null, putting: -0.5 } },
      [R2]: { event: 'Fall qualifier', eventRound: 2, sg: empty },
      [R3]: { event: null, eventRound: null, sg: empty },
    });
  });

  it('a database with no tournaments in it still exports; any other failed read exports nothing', async () => {
    state.errors = { golf_tournament_player_rounds: { message: 'relation "golf_tournament_player_rounds" does not exist', code: '42P01' } };
    await expect(readRoundHolesForExport([R1])).resolves.toMatchObject({ success: true });
    state.errors = { golf_tournament_player_rounds: { message: 'timeout', code: '57014' } };
    await expect(readRoundHolesForExport([R1])).resolves.toMatchObject({ success: false, code: 'failed' });
    state.errors = { golf_rounds: { message: 'timeout', code: '57014' } };
    await expect(readRoundHolesForExport([R1])).resolves.toMatchObject({ success: false, code: 'failed' });
  });

  it('a round the caller may not read comes back with no holes, as the policies leave it out', async () => {
    state.holes = [{ round_id: R1, hole_number: 1, par: 4, score: 4 }];
    const res = await readRoundHolesForExport([R1, R2]);
    expect(res.success && res.data[R2]).toBeUndefined();
  });

  it('refuses what isn’t a round id, and a caller who isn’t signed in, before reading anything', async () => {
    await expect(readRoundHolesForExport(['not-an-id'])).resolves.toMatchObject({ success: false, code: 'invalid' });
    await expect(readRoundHolesForExport([])).resolves.toMatchObject({ success: false, code: 'invalid' });
    state.user = null;
    await expect(readRoundHolesForExport([R1])).resolves.toMatchObject({ success: false, code: 'unauthorized' });
    expect(state.asked).toEqual([]);
  });

  it('a failed read is a failure, never an export with holes missing', async () => {
    state.errors = { golf_holes: { message: 'timeout', code: '57014' } };
    await expect(readRoundHolesForExport([R1])).resolves.toMatchObject({ success: false, code: 'failed' });
  });
});
