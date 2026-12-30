import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShotRecord } from '@/lib/types/golf';

/** RND-C18: a player corrects a hole of a posted round; a coach answers the ones that wait. */
type Row = Record<string, unknown>;
type DbError = { code?: string; message?: string; details?: string };
const db = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  tables: {} as Record<string, Row[]>,
  fail: {} as Record<string, { code: string; message: string }>,
  rpc: { data: null, error: null } as { data: unknown; error: unknown },
  calls: [] as { name: string; args: Row }[],
  order: [] as string[],
}));

function client() {
  const from = (table: string) => {
    const eq: Row = {};
    let within: [string, unknown[]] | null = null;
    const rows = () =>
      (db.tables[table] ?? []).filter((r) => Object.entries(eq).every(([c, v]) => r[c] === v) && (!within || within[1].includes(r[within[0]])));
    const q: Row = {};
    for (const m of ['select', 'order', 'limit']) q[m] = () => q;
    q.eq = (c: string, v: unknown) => ((eq[c] = v), q);
    q.in = (c: string, v: unknown[]) => ((within = [c, v]), q);
    q.maybeSingle = async () => (db.fail[table] ? { data: null, error: db.fail[table] } : { data: rows()[0] ?? null, error: null });
    q.then = (ok: (r: unknown) => unknown) => Promise.resolve(db.fail[table] ? { data: null, error: db.fail[table] } : { data: rows(), error: null }).then(ok);
    return q;
  };
  return {
    from,
    rpc(this: unknown, name: string, args: Row) {
      // supabase-js reads `this.rest`: an unbound call is a crash in the app, so it is one here.
      if (!this) throw new Error('rpc lost its client');
      db.calls.push({ name, args });
      return Promise.resolve(db.rpc);
    },
    auth: { getUser: async () => (db.order.push('auth'), { data: { user: db.user } }) },
  };
}
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => client()) }));
vi.mock('@/lib/admin/observed-action', () => ({ withAdminObserved: (_n: string, _o: unknown, fn: unknown) => fn }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const late = vi.hoisted(() => ({ jobs: [] as (() => unknown)[] }));
vi.mock('next/server', () => ({ after: (job: () => unknown) => late.jobs.push(job) }));
vi.mock('@/lib/cache/golf-stats-calculator', () => ({ invalidateOnRoundComplete: vi.fn(async () => ({ warnings: [] })) }));
vi.mock('@/lib/coachhelm/v3/standing/refresh-queue', () => ({ markTeamStandingDirty: vi.fn(async () => ({ status: 'marked' })) }));
vi.mock('@/lib/golf/qualifier-standings', () => ({ updateQualifierEntryStats: vi.fn(async () => undefined) }));

import { invalidateOnRoundComplete } from '@/lib/cache/golf-stats-calculator';
import { markTeamStandingDirty } from '@/lib/coachhelm/v3/standing/refresh-queue';
import { updateQualifierEntryStats } from '@/lib/golf/qualifier-standings';
import { logServerError } from '@/lib/server-error-logger';
import { addMissedPenalty } from '@/lib/golf/round-correction/missed-penalty';
import { correctPostedHole, decideHoleCorrection, loadHoleForCorrection } from '../round-correction';

const ROUND = '00000000-0000-4000-8000-0000000000b1';
const PLAYER = '00000000-0000-4000-8000-0000000000c1';
const ASK = '00000000-0000-4000-8000-0000000000d1';
const QUALIFIER = '00000000-0000-4000-8000-0000000000e1';

const shot = (over: Partial<ShotRecord>): ShotRecord => ({
  shotNumber: 1, shotType: 'tee', clubType: 'driver', lieBefore: 'tee', distanceToHoleBefore: 400, distanceUnitBefore: 'yards',
  result: 'rough', distanceToHoleAfter: 150, distanceUnitAfter: 'yards', shotDistance: 250, isPenalty: false, ...over,
});
const POSTED: ShotRecord[] = [
  shot({}),
  shot({ shotNumber: 2, shotType: 'approach', clubType: 'non_driver', lieBefore: 'rough', distanceToHoleBefore: 150, result: 'green', distanceToHoleAfter: 20, distanceUnitAfter: 'feet', shotDistance: 143 }),
  shot({ shotNumber: 3, shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 20, distanceUnitBefore: 'feet', result: 'green', distanceToHoleAfter: 2, distanceUnitAfter: 'feet', shotDistance: 18 }),
  shot({ shotNumber: 4, shotType: 'putting', clubType: 'putter', lieBefore: 'green', distanceToHoleBefore: 2, distanceUnitBefore: 'feet', result: 'hole', distanceToHoleAfter: 0, distanceUnitAfter: 'feet', shotDistance: 2 }),
];
const WITH_PENALTY = addMissedPenalty(POSTED, 0, 'water')!;
const SEEN = { shotIds: ['00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f2'], corrections: 1 };
const ask = (over: Partial<Parameters<typeof correctPostedHole>[0]> = {}) => correctPostedHole({ roundId: ROUND, holeNumber: 7, shots: WITH_PENALTY, seen: SEEN, ...over });
const runLate = async () => { for (const job of late.jobs) await job(); };

beforeEach(() => {
  Object.assign(db, {
    user: { id: 'user-1' },
    tables: {
      golf_rounds: [{ id: ROUND, player_id: PLAYER, qualifier_id: null, status: 'completed' }],
      golf_players: [{ id: PLAYER, user_id: 'user-1' }],
      golf_holes: [{ id: 'h7', round_id: ROUND, hole_number: 7, par: 4, yardage: 400, score: 4 }],
      golf_shots: [], putt_details: [], approach_miss_details: [], golf_round_corrections: [],
    },
    fail: {},
    rpc: { data: { result: 'applied', correction_id: ASK, score_before: 4, score_after: 5 }, error: null },
    calls: [], order: [],
  });
  late.jobs = [];
  vi.clearAllMocks();
});

describe('correctPostedHole', () => {
  it('changes a practice round at once, and works its stats out again', async () => {
    expect(await ask()).toEqual({ success: true, status: 'applied', scoreBefore: 4, scoreAfter: 5 });
    const { name, args } = db.calls[0]!;
    expect(name).toBe('request_golf_round_correction');
    expect(args).toMatchObject({ p_round_id: ROUND, p_hole_number: 7 });
    const sent = args.p_after as { hole: Row; shots: Row[]; putt_details: Row[]; approach_details: Row[] };
    expect(sent.hole).toMatchObject({ hole_number: 7, par: 4, yardage: 400, score: 5, putts: 2, penalty_strokes: 1, gir: false });
    expect(sent.shots.map((s) => [s.shot_number, s.result, s.is_penalty])).toEqual([
      [1, 'rough', false], [2, 'penalty', true], [3, 'green', false], [4, 'green', false], [5, 'hole', false],
    ]);
    expect(sent.putt_details.map((p) => p.shot_number)).toEqual([4, 5]);
    await runLate();
    expect(invalidateOnRoundComplete).toHaveBeenCalledWith(PLAYER, ROUND);
    expect(markTeamStandingDirty).toHaveBeenCalledWith(PLAYER);
    expect(updateQualifierEntryStats).not.toHaveBeenCalled();
  });

  it('leaves a qualifier score and its stats alone until the coach says yes', async () => {
    db.tables.golf_rounds![0]!.qualifier_id = QUALIFIER;
    db.rpc = { data: { result: 'waiting', correction_id: ASK, score_before: 4, score_after: 5 }, error: null };
    expect(await ask()).toEqual({ success: true, status: 'waiting', scoreBefore: 4, scoreAfter: 5 });
    await runLate();
    expect(invalidateOnRoundComplete).not.toHaveBeenCalled();
    expect(updateQualifierEntryStats).not.toHaveBeenCalled();
  });

  it('uses the posted hole’s own par and yardage, not the screen’s', async () => {
    db.tables.golf_holes![0]!.par = 5;
    await ask();
    expect((db.calls[0]!.args.p_after as { hole: Row }).hole).toMatchObject({ par: 5, yardage: 400 });
  });

  it('keeps a distance nobody recorded unknown, never a real 0', async () => {
    // As mapShotToRecord hands them over: an empty distance reads 0.
    const shots = [
      { ...POSTED[0]!, shotDistance: 0 },
      { ...POSTED[1]!, result: 'rough' as const, distanceToHoleAfter: 0, distanceUnitAfter: 'yards' as const, shotDistance: 0 },
      { ...POSTED[2]!, distanceToHoleBefore: 0, shotDistance: 0 },
      { ...POSTED[3]!, shotDistance: 0 },
    ];
    await ask({ shots });
    const sent = db.calls[0]!.args.p_after as { shots: Row[]; putt_details: Row[]; approach_details: Row[] };
    expect(sent.shots.map((s) => [s.distance_to_hole_before, s.distance_to_hole_after, s.shot_distance, s.putt_distance_feet])).toEqual([
      [400, 150, null, null], [150, null, null, null], [null, 2, null, null], [2, 0, 0, 2],
    ]);
    expect(sent.putt_details.map((p) => p.distance_feet)).toEqual([null, 2]);
    expect(sent.approach_details.map((a) => a.distance_from_green_yards)).toEqual([null]);
  });

  it('signs in before it reads anything', async () => {
    db.user = null;
    expect(await ask()).toEqual({ success: false, error: 'You must be signed in' });
    expect(db.calls).toEqual([]);
  });

  it.each([
    ['someone else’s round', () => { db.tables.golf_players = [{ id: PLAYER, user_id: 'user-2' }]; }, 'That round could not be found'],
    ['a round that is not there', () => { db.tables.golf_rounds = []; }, 'That round could not be found'],
    ['a hole that is not on it', () => { db.tables.golf_holes = []; }, 'This hole has no shots to correct'],
  ])('refuses %s before it asks the database to change anything', async (_what, arrange, error) => {
    arrange();
    expect(await ask()).toEqual({ success: false, error });
    expect(db.calls).toEqual([]);
  });

  it('names the shot that can’t be right', async () => {
    const shots = WITH_PENALTY.map((s, i) => (i === 0 ? { ...s, distanceToHoleBefore: 4000 } : s));
    expect(await ask({ shots })).toEqual({ success: false, error: 'Hole 7, shot 1: distance to the hole must be 1000 yards or less.' });
    expect(db.calls).toEqual([]);
  });

  it('refuses a hole that does not end in the hole', async () => {
    const res = await ask({ shots: WITH_PENALTY.slice(0, 4) });
    expect(res.success).toBe(false);
    expect(db.calls).toEqual([]);
  });

  it.each([
    ['busy', 'This round is being saved somewhere else. Try again'],
    ['not_yours', 'That round could not be found'],
    ['not_finished', 'Finish the round first'],
    ['no_shots', 'This hole has no shots to correct'],
    ['card_not_whole', 'This round is missing a hole score, so it can’t be corrected here'],
    ['shots_missing', 'This hole has fewer shots saved than its score. Add the missing one first'],
    ['not_whole', 'Every stroke on the hole has to be on the list, and the last one in the hole'],
  ])('says why when the database refuses: %s', async (reason, error) => {
    db.rpc = { data: { result: 'refused', reason }, error: null };
    expect(await ask()).toEqual({ success: false, error });
    expect(logServerError).not.toHaveBeenCalled();
  });

  it.each<[string, DbError, string, number]>([
    ['the change is not live yet', { code: 'PGRST202', message: 'no function' }, 'Correcting a posted round is not available yet', 0],
    ['an official tournament', { code: 'P0001', message: 'official' }, 'This tournament’s result is official, so its scores can’t change', 0],
    ['a closed tournament round', { code: 'P0001', message: 'round_closed' }, 'This tournament round is closed. A coach has to open it again first', 0],
    ['the shared demo team', { code: '42501', message: 'x', details: 'golf_demo_read_only' }, 'This is a shared demo team: changes are not saved.', 0],
    ['anything else', { code: 'XX000', message: 'boom' }, 'Could not save. Try again', 1],
  ])('answers in plain words for %s', async (_what, error, said, logged) => {
    db.rpc = { data: null, error };
    expect(await ask()).toEqual({ success: false, error: said });
    expect(logServerError).toHaveBeenCalledTimes(logged);
  });

  it('never says a score changed when it can’t read the answer', async () => {
    db.rpc = { data: null, error: null };
    expect(await ask()).toEqual({ success: false, error: 'Could not save. Try again' });
    expect(logServerError).toHaveBeenCalledTimes(1);
  });
});

describe('decideHoleCorrection', () => {
  const answer = (over: Row = {}) => ({ data: { result: 'applied', correction_id: ASK, round_id: ROUND, player_id: PLAYER, qualifier_id: QUALIFIER, score_before: 4, score_after: 5, ...over }, error: null });

  it('a yes moves the score, the qualifier and the stats', async () => {
    db.rpc = answer();
    expect(await decideHoleCorrection({ correctionId: ASK, approve: true })).toEqual({ success: true, status: 'applied' });
    expect(db.calls).toEqual([{ name: 'decide_golf_round_correction', args: { p_correction_id: ASK, p_approve: true } }]);
    expect(updateQualifierEntryStats).toHaveBeenCalledWith(QUALIFIER, PLAYER);
    await runLate();
    expect(invalidateOnRoundComplete).toHaveBeenCalledWith(PLAYER, ROUND);
  });

  it('a saved yes stays a yes when the qualifier’s figures can’t be redone', async () => {
    db.rpc = answer();
    vi.mocked(updateQualifierEntryStats).mockRejectedValueOnce(new Error('down'));
    expect(await decideHoleCorrection({ correctionId: ASK, approve: true })).toEqual({ success: true, status: 'applied' });
    expect(logServerError).toHaveBeenCalledTimes(1);
  });

  it.each(['declined', 'withdrawn'])('a no changes nothing on the round: %s', async (result) => {
    db.rpc = answer({ result });
    expect(await decideHoleCorrection({ correctionId: ASK, approve: false })).toEqual({ success: true, status: result });
    await runLate();
    expect(updateQualifierEntryStats).not.toHaveBeenCalled();
    expect(invalidateOnRoundComplete).not.toHaveBeenCalled();
  });

  it.each([
    [{ reason: 'not_yours' }, 'That correction is not yours to answer'],
    [{ reason: 'hole_changed' }, 'The hole changed after this was asked, so the player has to ask again'],
    [{ reason: 'already_decided', status: 'applied' }, 'This correction was already approved'],
    [{ reason: 'already_decided', status: 'declined' }, 'This correction was already turned down'],
    [{ reason: 'already_decided', status: 'withdrawn' }, 'The player took this correction back'],
  ])('says why it can’t be answered: %j', async (over, error) => {
    db.rpc = { data: { result: 'refused', ...over }, error: null };
    expect(await decideHoleCorrection({ correctionId: ASK, approve: true })).toEqual({ success: false, error });
  });

  it('refuses an id that is not one', async () => {
    expect(await decideHoleCorrection({ correctionId: 'x', approve: true })).toEqual({ success: false, error: 'That correction is not yours to answer' });
    expect(db.calls).toEqual([]);
  });
});

describe('a hole that changed after the sheet opened', () => {
  it('tells the database which shots and how many corrections the player was shown', async () => {
    await ask();
    expect(db.calls[0]!.args).toMatchObject({ p_seen_shots: SEEN.shotIds, p_seen_corrections: 1 });
  });

  it('says the sheet is out of date, so the screen can offer the newest version', async () => {
    db.rpc = { data: { result: 'refused', reason: 'hole_changed' }, error: null };
    expect(await ask()).toEqual({ success: false, changed: true, error: 'This hole was changed somewhere else after you opened it. Open the newest version to correct it' });
    expect(late.jobs).toHaveLength(0);
  });

  it('never asks without saying what was shown', async () => {
    expect(await ask({ seen: undefined as never })).toMatchObject({ success: false });
    expect(await ask({ seen: { shotIds: [], corrections: 0 } })).toMatchObject({ success: false });
    expect(db.calls).toHaveLength(0);
  });
});

describe('loadHoleForCorrection', () => {
  beforeEach(() => {
    const row = (n: number, over: Row) => ({
      id: `s${n}`, round_id: ROUND, hole_number: 7, shot_number: n, shot_type: 'putting', club_type: 'putter', lie_before: 'green', distance_to_hole_before: 20,
      distance_unit_before: 'feet', result: 'green', distance_to_hole_after: 2, distance_unit_after: 'feet', shot_distance: 18, is_penalty: false, penalty_type: null, ...over,
    });
    db.tables.golf_shots = [
      row(1, { shot_type: 'tee', club_type: 'driver', lie_before: 'tee', distance_to_hole_before: 170, distance_unit_before: 'yards', result: 'green', distance_to_hole_after: 20 }),
      row(2, {}),
      row(3, { distance_to_hole_before: 2, result: 'hole', distance_to_hole_after: 0 }),
      { ...row(1, {}), id: 'other', hole_number: 8 },
    ];
    db.tables.putt_details = [{ shot_id: 's2', miss_tags: ['short'], break_direction: 'left_to_right', estimated_break_inches: 14 }];
  });

  it('gives the hole’s own shots, with their details and without their row ids', async () => {
    const res = await loadHoleForCorrection({ roundId: ROUND, holeNumber: 7 });
    if (!res.success) throw new Error(res.error);
    expect(res.hole).toMatchObject({ number: 7, par: 4, yardage: 400, score: 4 });
    expect(res.hole.shots.map((s) => [s.shotNumber, s.shotType, s.result])).toEqual([[1, 'tee', 'green'], [2, 'putting', 'green'], [3, 'putting', 'hole']]);
    expect(res.hole.shots[1]!.puttMissTags).toEqual(['short']);
    // An id would make the edit sheet write straight to the shot, which a posted round refuses.
    expect(res.hole.shots.some((s) => 'id' in s)).toBe(false);
  });

  it('says which shots and how many corrections of this hole it opened on', async () => {
    db.tables.golf_round_corrections = [{ id: 'c1', round_id: ROUND, hole_number: 7 }, { id: 'c2', round_id: ROUND, hole_number: 7 }, { id: 'c3', round_id: ROUND, hole_number: 8 }];
    const res = await loadHoleForCorrection({ roundId: ROUND, holeNumber: 7 });
    expect(res).toMatchObject({ success: true, hole: { seen: { shotIds: ['s1', 's2', 's3'], corrections: 2 } } });
  });

  it('keeps the break a putt was saved with when the hole is corrected', async () => {
    const res = await loadHoleForCorrection({ roundId: ROUND, holeNumber: 7 });
    if (!res.success) throw new Error(res.error);
    expect(res.hole.shots[1]).toMatchObject({ puttBreak: 'left_to_right', puttEstimatedBreakInches: 14 });
    expect(res.hole.shots[2]).not.toHaveProperty('puttEstimatedBreakInches');
    expect(await ask({ shots: addMissedPenalty(res.hole.shots, 0, 'ob')! })).toMatchObject({ success: true });
    const putts = (db.calls[0]!.args.p_after as { putt_details: Row[] }).putt_details;
    expect(putts.filter((p) => 'estimated_break_inches' in p)).toEqual([expect.objectContaining({ break_direction: 'left_to_right', estimated_break_inches: 14, miss_tags: ['short'] })]);
  });

  it.each(['golf_shots', 'golf_holes', 'putt_details', 'golf_round_corrections'])('says so when %s can’t be read, rather than show part of a hole', async (table) => {
    db.fail = { [table]: { code: '57014', message: 'timeout' } };
    expect(await loadHoleForCorrection({ roundId: ROUND, holeNumber: 7 })).toEqual({ success: false, error: 'Could not load the shots. Try again' });
    expect(logServerError).toHaveBeenCalledTimes(1);
  });

  it('says why a hole posted without a score can’t be corrected', async () => {
    db.tables.golf_holes![0]!.score = null;
    expect(await loadHoleForCorrection({ roundId: ROUND, holeNumber: 7 })).toEqual({ success: false, error: 'This round is missing a hole score, so it can’t be corrected here' });
  });

  it('has nothing to correct on a hole without shots', async () => {
    db.tables.golf_shots = [];
    expect(await loadHoleForCorrection({ roundId: ROUND, holeNumber: 7 })).toEqual({ success: false, error: 'This hole has no shots to correct' });
  });
});
