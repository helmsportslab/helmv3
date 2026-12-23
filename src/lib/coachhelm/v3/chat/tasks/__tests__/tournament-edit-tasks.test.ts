/**
 * update_tournament and cancel_tournament (21 Dec 2026). A fake database that the mocked actions change the way the app's
 * functions do (a version per write, a refusal by name), so the order of the writes and what a half-finished change says
 * are both tested. Names are synthetic.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const a = vi.hoisted(() => ({ round: vi.fn(), cancel: vi.fn(), update: vi.fn(), remove: vi.fn(), untrack: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ updateTournamentRound: a.round, setTournamentCancelled: a.cancel, untrackTournament: a.untrack }));
vi.mock('@/app/golf/actions/tournaments', () => ({ updateTournament: a.update, deleteTournament: a.remove }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn(), deleteGolfEvent: vi.fn() }));

import { AVERY, BLAKE, OTHER_TEAM, STRANGER, TEAM, coachWho, fakeSb, playerWho, toolCtx } from '../../context/__tests__/fake-sb';
import type { StoredProposal } from '../kit';
import { cancelTournamentTool, updateTournamentTool, type CancelInput, type UpdateInput } from '../tournament-edit-tasks';

const T = '70000000-0000-4000-8000-000000000001';
/** Seven in the lineup: one more than the widest format plays. */
const SEVEN = Array.from({ length: 7 }, (_, i) => `60000000-0000-4000-8000-00000000000${i}`);
const R = (n: number) => `80000000-0000-4000-8000-00000000000${n}`;
const BIRCH = '50000000-0000-4000-8000-000000000003';
const ELM = '50000000-0000-4000-8000-000000000001';

type Row = Record<string, unknown>;
const update = (over: Partial<UpdateInput> = {}): UpdateInput => ({ tournament_id: T, name: null, host: null, kind: null, format: null, results_link: null, course: null, course_id: null, rounds: null, ...over });
const cancel = (over: Partial<CancelInput> = {}): CancelInput => ({ tournament_id: T, action: 'cancel', round: null, reason: null, ...over });
const fact = (p: StoredProposal, label: string) => p.facts.find((f) => f.label === label)?.value;
const stored = (p: StoredProposal, key = 'card-1') => ({ ...(JSON.parse(JSON.stringify(p)) as StoredProposal), idempotency_key: key });

/** Three rounds, 22 to 24 Jan 2027, 8:00 AM Eastern, at Birch Hollow. */
const db = (opts: { asks?: boolean; round?: (n: number) => Row; event?: (n: number) => Row; tournament?: Row; scores?: Row[]; attendance?: Row[]; more?: Row[]; lineup?: string[] } = {}) => {
  const days = ['2027-01-22', '2027-01-23', '2027-01-24'];
  return fakeSb({
    golf_tournaments: { rows: [{ id: T, team_id: TEAM, name: 'Lakeside Cup', start_date: days[0], end_date: days[2], course_id: BIRCH, format: '5c4', players_per_team: 5, event_kind: 'regular', host: null, results_url: null, version: 4, lineup_locked_at: null, ...opts.tournament }, ...(opts.more ?? [])] },
    golf_tournament_rounds: { rows: days.map((_, i) => ({ round_event_id: R(i + 1), tournament_id: T, round_number: i + 1, status: 'upcoming', start_type: 'tee_times', course_id: BIRCH, ...opts.round?.(i + 1) })) },
    golf_events: { rows: days.map((d, i) => ({ id: R(i + 1), team_id: TEAM, title: `Lakeside Cup · R${i + 1}`, event_type: 'tournament', start_time: `${d}T13:00:00+00:00`, all_day: false, location: 'Birch Hollow', status: 'confirmed', requires_rsvp: opts.asks ?? false, ...opts.event?.(i + 1) })) },
    golf_tournament_entries: { rows: (opts.lineup ?? [AVERY, BLAKE]).map((p) => ({ tournament_id: T, player_id: p, role: 'lineup' })) },
    golf_tournament_player_rounds: { rows: opts.scores ?? [] },
    golf_event_attendance: { rows: opts.attendance ?? [1, 2, 3].flatMap((n) => [AVERY, BLAKE].map((p) => ({ event_id: R(n), player_id: p, notified_at: '2026-12-01T00:00:00Z' }))) },
    golf_players: { rows: [{ id: AVERY, user_id: 'u-avery' }, { id: BLAKE, user_id: null }] },
    golf_courses: { rows: [{ id: BIRCH, name: 'Birch Hollow', city: 'Pinehurst', state: 'NC', normalized_name: 'birch hollow', deleted_at: null }, { id: ELM, name: 'Old Elm', city: 'Fairview', state: 'OH', normalized_name: 'old elm', deleted_at: null }] },
    golf_team_settings: { rows: [{ team_id: TEAM, timezone: 'America/New_York' }] },
  });
};
const ctx = (sb: unknown) => toolCtx(sb, coachWho());

/** The actions as the app's functions behave: one version per write, the row changed, a stale version refused. */
function live(tables: ReturnType<typeof db>['tables']) {
  const t = () => tables.golf_tournaments!.rows!.find((r) => r.id === T) as Row & { version: number };
  const event = (id: string) => tables.golf_events!.rows!.find((r) => r.id === id) as Row;
  const stale = { success: false, code: 'stale', error: 'This tournament changed since you opened it.' };
  a.update.mockImplementation(async (_id: string, i: Row, version: number) => {
    if (version !== t().version) return stale;
    const col: Record<string, string> = { name: 'name', host: 'host', kind: 'event_kind', format: 'format', playersPerTeam: 'players_per_team', resultsUrl: 'results_url', courseId: 'course_id' };
    for (const [k, c] of Object.entries(col)) if (k in i) t()[c] = i[k];
    if (i.rounds) tables.golf_tournament_rounds!.rows!.forEach((r) => (r.course_id = i.courseId));
    return { success: true, data: { version: (t().version += 2) } };
  });
  a.round.mockImplementation(async (id: string, p: Row, version: number) => {
    if (version !== t().version) return stale;
    Object.assign(event(id), { start_time: p.startAt, all_day: p.allDay });
    return { success: true, data: { version: (t().version += 1), teeTimesShifted: 0 } };
  });
  a.cancel.mockImplementation(async (_id: string, round: string | null, off: boolean, _why: string | null, version: number) => {
    if (version !== t().version) return stale;
    const ids = round ? [round] : [R(1), R(2), R(3)];
    ids.forEach((id) => (event(id).status = off ? 'cancelled' : 'confirmed'));
    return { success: true, data: { version: (t().version += 1), changedEventIds: ids } };
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  for (const f of Object.values(a)) f.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('update_tournament: the card', () => {
  it('shows what it is now and after, writes nothing, and says nobody is told when no round asks for replies', async () => {
    const { sb, writes } = db();
    const p = await updateTournamentTool.plan(ctx(sb), update({ name: 'Lakeside Classic', host: 'Lakeside', rounds: [{ round: 3, date: '2027-01-25', first_tee: '09:30' }] }));
    expect(writes).toEqual([]);
    expect(p.summary).toBe('Change Lakeside Cup: name, host, round 3.');
    expect(fact(p, 'Event')).toBe('Lakeside Cup · Fri, Jan 22 to Sun 24, 2027');
    expect(fact(p, 'Now')).toBe('Lakeside Cup · No host · Round 3: Sun, Jan 24, 8:00 AM');
    expect(fact(p, 'After')).toBe('Lakeside Classic · Host Lakeside · Round 3: Mon, Jan 25, 9:30 AM');
    expect(fact(p, 'Told')).toBe('Nobody is notified: these rounds do not ask for replies. Players see the change on their calendar.');
    expect(p.notifications).toEqual([]);
    expect(p.delivery).toBeNull();
    expect(p.undo).toEqual({ window: true, after: 'Change it back in Tournaments, or ask me.' });
  });

  it('names who is told of a moved round, word for word, once per round', async () => {
    const { sb } = db({ asks: true });
    const p = await updateTournamentTool.plan(ctx(sb), update({ name: 'Lakeside Classic', rounds: [{ round: 2, date: null, first_tee: '10:00' }, { round: 3, date: null, first_tee: '11:00' }] }));
    expect(fact(p, 'Told (1)')).toBe('Avery Lane');
    expect(fact(p, 'Will not be told')).toBe('Blake Ortiz (no account yet)');
    expect(fact(p, 'They see')).toBe('Event updated: Lakeside Classic · R2\nSat, Jan 23 at 10:00 AM at Birch Hollow');
    expect(fact(p, 'They also see')).toBe('Event updated: Lakeside Classic · R3\nSun, Jan 24 at 11:00 AM at Birch Hollow');
    expect(p.delivery).toMatchObject({ channels: ['in_app'], title: 'Event updated: Lakeside Classic · R2', note: '2 notices, one for each round that moves.' });
    expect(p.recipients).toEqual([{ id: AVERY, name: 'Avery Lane', role: 'player' }]);
    expect(p.not_reached).toEqual([{ id: BLAKE, name: 'Blake Ortiz', role: 'player', reason: 'no account yet' }]);
    expect(p.undo?.after).toBe('Change it back in Tournaments, or ask me. A notice that has gone out stays sent.');
    // A name on its own is not something the app tells anyone.
    const quiet = await updateTournamentTool.plan(ctx(sb), update({ name: 'Lakeside Classic' }));
    expect(fact(quiet, 'Told')).toBe('Nobody is notified. Players see the change on their calendar.');
  });

  it('says a day in the past and another tournament on the new days', async () => {
    const { sb } = db({ more: [{ id: 'x', team_id: TEAM, name: 'Sandhills Invitational', start_date: '2027-01-25', end_date: '2027-01-26' }] });
    const p = await updateTournamentTool.plan(ctx(sb), update({ rounds: [{ round: 3, date: '2027-01-25', first_tee: null }] }));
    expect(fact(p, 'Check first')).toBe('Sandhills Invitational, Mon, Jan 25 to Tue 26, 2027, is on some of the same days.');
    const back = await updateTournamentTool.plan(ctx(sb), update({ rounds: [{ round: 1, date: '2026-12-18', first_tee: null }] }));
    expect(fact(back, 'Check first')).toBe('Round 1 moves to a day that has passed.');
    // The card draws the check at its top, so the note under it does not say it again.
    expect(back.visible_note).toBeUndefined();
  });

  it('refuses what the app would refuse, before a card', async () => {
    const plan = (o: Parameters<typeof db>[0], i: Partial<UpdateInput>) => updateTournamentTool.plan(ctx(db(o).sb), update(i));
    await expect(plan({}, {})).rejects.toThrow('Say what should change: the name, the course, the days or tee times, the format, the kind, the host or the results link.');
    await expect(plan({}, { name: 'Lakeside Cup' })).rejects.toThrow('That is already how Lakeside Cup is set. Nothing to change.');
    await expect(plan({}, { rounds: [{ round: 4, date: '2027-01-25', first_tee: null }] })).rejects.toThrow('Lakeside Cup has 3 rounds. Adding or removing a round is done in Tournaments: open it, then Edit.');
    await expect(plan({}, { rounds: [{ round: 3, date: '2027-01-21', first_tee: null }] })).rejects.toThrow('Rounds go in order: round 3 cannot start before round 2.');
    await expect(plan({ round: (n) => (n === 1 ? { status: 'final' } : {}) }, { rounds: [{ round: 1, date: '2027-01-21', first_tee: null }] })).rejects.toThrow('Round 1 has started, so it cannot be moved.');
    await expect(plan({ event: (n) => (n === 2 ? { status: 'cancelled' } : {}) }, { rounds: [{ round: 2, date: null, first_tee: '09:00' }] })).rejects.toThrow('Round 2 is cancelled. Restore it first.');
    await expect(plan({ event: () => ({ status: 'cancelled' }) }, { name: 'X Cup' })).rejects.toThrow('Lakeside Cup is cancelled. Restore it before changing it.');
    await expect(plan({ round: (n) => (n === 1 ? { status: 'live' } : {}) }, { format: '6c5' })).rejects.toThrow('Round 1 has started, so the format cannot change here.');
    await expect(plan({ lineup: SEVEN }, { format: '6c5' })).rejects.toThrow('7 players are in the lineup, and that format plays 6. Change the lineup first.');
    await expect(plan({ tournament: { lineup_locked_at: '2026-12-01T00:00:00Z' } }, { format: '6c5' })).rejects.toThrow('The lineup is locked, so the format cannot change here.');
    await expect(plan({}, { course: 'Quail Point' })).rejects.toThrow('Quail Point is not in the course library, and a course typed by hand can only be set when the tournament is created. Add the course to the library first.');
    await expect(plan({ round: (n) => (n === 3 ? { course_id: ELM } : {}) }, { course: 'Old Elm' })).rejects.toThrow('The rounds of Lakeside Cup are on different courses. Change them in Tournaments: open it, then Edit.');
    await expect(plan({ tournament: { team_id: OTHER_TEAM } }, { name: 'X Cup' })).rejects.toThrow(/not one of your team’s/);
    await expect(updateTournamentTool.plan(toolCtx(db().sb, playerWho(), 'player'), update({ name: 'X Cup' }))).rejects.toThrow('Only a coach can do that.');
  });
});

describe('update_tournament: the write', () => {
  it('saves the details in one write, then moves the rounds in an order that is always legal', async () => {
    const { sb, tables } = db();
    live(tables);
    // All three move a day later: the last goes first, so no round ever lands on one still in its way.
    const p = await updateTournamentTool.plan(ctx(sb), update({ name: 'Lakeside Classic', rounds: [1, 2, 3].map((n) => ({ round: n, date: `2027-01-2${n + 2}`, first_tee: null })) }));
    const r = await updateTournamentTool.commit(ctx(sb), stored(p));
    expect(a.update.mock.calls).toEqual([[T, { name: 'Lakeside Classic' }, 4]]);
    expect(a.round.mock.calls.map((c) => [c[0], c[1], c[2]])).toEqual([
      [R(3), { startAt: '2027-01-25T13:00:00.000Z', allDay: false }, 6],
      [R(2), { startAt: '2027-01-24T13:00:00.000Z', allDay: false }, 7],
      [R(1), { startAt: '2027-01-23T13:00:00.000Z', allDay: false }, 8],
    ]);
    expect(r).toMatchObject({ status: 'completed', summary: 'Lakeside Classic is updated: name, round 1, round 2, round 3.', created: [{ kind: 'tournament', id: T, href: `/golf/dashboard/tournaments/${T}`, label: 'Lakeside Classic' }], notifications: [] });
    // The same card again: everything is in place, nothing is written.
    a.update.mockClear();
    a.round.mockClear();
    expect(await updateTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'completed' });
    expect(a.update).not.toHaveBeenCalled();
    expect(a.round).not.toHaveBeenCalled();
  });

  it('a new course goes on every round with its own day and time, and never drops a round', async () => {
    const { sb, tables } = db({ event: (n) => (n === 3 ? { all_day: true, start_time: '2027-01-24T00:00:00+00:00' } : {}) });
    live(tables);
    const p = await updateTournamentTool.plan(ctx(sb), update({ course: 'Old Elm' }));
    expect(fact(p, 'After')).toBe('Old Elm, Fairview, OH, for every round');
    await updateTournamentTool.commit(ctx(sb), stored(p));
    expect(a.update.mock.calls).toEqual([
      [T, { courseId: ELM, rounds: [{ date: '2027-01-22', courseId: ELM, startType: 'tee_times', firstTeeAt: '2027-01-22T13:00:00.000Z' }, { date: '2027-01-23', courseId: ELM, startType: 'tee_times', firstTeeAt: '2027-01-23T13:00:00.000Z' }, { date: '2027-01-24', courseId: ELM, startType: 'tee_times', firstTeeAt: null }] }, 4],
    ]);
  });

  it('sends a format with its players and counting', async () => {
    const { sb, tables } = db();
    live(tables);
    const p = await updateTournamentTool.plan(ctx(sb), update({ format: '6c5', kind: 'conference', results_link: 'https://results.example.com/lakeside' }));
    expect(fact(p, 'Now')).toBe('Regular · 5 play, 4 count · No results link');
    await updateTournamentTool.commit(ctx(sb), stored(p));
    expect(a.update.mock.calls[0]![1]).toEqual({ format: '6c5', playersPerTeam: 6, counting: 5, kind: 'conference', resultsUrl: 'https://results.example.com/lakeside' });
  });

  it('a part that fails after another saved is told as partly done, by name', async () => {
    const { sb, tables } = db();
    live(tables);
    const p = await updateTournamentTool.plan(ctx(sb), update({ host: 'Lakeside', rounds: [{ round: 3, date: '2027-01-25', first_tee: null }] }));
    a.round.mockResolvedValue({ success: false, code: 'round_started', error: 'R3 is under way, so it can’t be changed.' });
    const r = await updateTournamentTool.commit(ctx(sb), stored(p));
    expect(r).toMatchObject({ status: 'partial', summary: 'Lakeside Cup: host saved. Not everything went through.', partial_failures: ['Round 3 was not moved: R3 is under way, so it can’t be changed.'], retryable: false });
  });

  it('stops when the tournament cannot be read again after a write, and says which part was not tried', async () => {
    const { sb, tables } = db();
    live(tables);
    const p = await updateTournamentTool.plan(ctx(sb), update({ host: 'Lakeside', rounds: [{ round: 3, date: '2027-01-25', first_tee: null }] }));
    const real = a.update.getMockImplementation()!;
    a.update.mockImplementation(async (...args: unknown[]) => {
      const r = await real(...args);
      tables.golf_tournaments!.error = { message: 'timeout' };
      return r;
    });
    const r = await updateTournamentTool.commit(ctx(sb), stored(p));
    expect(r).toMatchObject({ status: 'partial', partial_failures: ['Round 3 was not moved: The tournament could not be read again after the change before it was saved.'] });
    expect(a.round).not.toHaveBeenCalled();
  });

  it('a move that landed although the action reported a failure is done, and a first write that fails saves nothing', async () => {
    const { sb, tables } = db();
    live(tables);
    const p = await updateTournamentTool.plan(ctx(sb), update({ rounds: [{ round: 3, date: '2027-01-25', first_tee: null }] }));
    const real = a.round.getMockImplementation()!;
    a.round.mockImplementation(async (...args: unknown[]) => {
      await real(...args);
      throw new Error('revalidateTag is not available here');
    });
    expect(await updateTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'completed' });
    const again = db();
    a.round.mockReset().mockResolvedValue({ success: false, code: 'failed', error: 'Couldn’t save this round. Try again.' });
    expect(await updateTournamentTool.commit(ctx(again.sb), stored(p))).toMatchObject({ status: 'failed', retryable: true, summary: 'Couldn’t save this round. Try again. Nothing was changed.' });
  });

  it('refuses a card whose tournament moved since, or whose notice would reach someone else', async () => {
    const { sb, tables } = db({ asks: true });
    live(tables);
    const p = await updateTournamentTool.plan(ctx(sb), update({ rounds: [{ round: 3, date: '2027-01-25', first_tee: null }] }));
    tables.golf_event_attendance!.rows!.push({ event_id: R(3), player_id: STRANGER, notified_at: null });
    expect(await updateTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'completed' });
    const b = db({ asks: true });
    live(b.tables);
    b.tables.golf_event_attendance!.rows = b.tables.golf_event_attendance!.rows!.filter((r) => r.player_id !== AVERY);
    expect(await updateTournamentTool.commit(ctx(b.sb), stored(p))).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    const c = db({ asks: true, event: (n) => (n === 3 ? { start_time: '2027-01-24T18:00:00+00:00' } : {}) });
    live(c.tables);
    a.round.mockClear();
    expect(await updateTournamentTool.commit(ctx(c.sb), stored(p))).toMatchObject({ status: 'failed', error: 'card_out_of_date', summary: 'Round 3 of Lakeside Cup was changed after this card was made. Nothing was changed. Ask for the change again.' });
    expect(a.round).not.toHaveBeenCalled();
    expect(await updateTournamentTool.commit(ctx(c.sb), { ...stored(p), input: {} })).toMatchObject({ status: 'failed', retryable: false });
  });

  it('refuses a late Confirm on what the card itself would now refuse: a round started or scored, a lineup locked or grown', async () => {
    const plan = async (over: Partial<UpdateInput>) => stored(await updateTournamentTool.plan(ctx(db().sb), update(over)));
    const refused = async (card: StoredProposal, opts: Parameters<typeof db>[0], why: string) => {
      const { sb, tables } = db(opts);
      live(tables);
      expect(await updateTournamentTool.commit(ctx(sb), card)).toMatchObject({ status: 'failed', retryable: false, summary: expect.stringContaining(why) });
      expect(a.update).not.toHaveBeenCalled();
      expect(a.round).not.toHaveBeenCalled();
    };
    const underWay = { round: (n: number) => (n === 1 ? { status: 'in_progress' } : {}) };
    await refused(await plan({ course: 'Old Elm' }), underWay, 'Round 1 of Lakeside Cup started after this card was made. Nothing was changed.');
    await refused(await plan({ format: '6c5' }), underWay, 'Round 1 of Lakeside Cup started');
    await refused(await plan({ rounds: [{ round: 1, date: null, first_tee: '09:00' }] }), underWay, 'Round 1 of Lakeside Cup started');
    await refused(await plan({ format: '6c5' }), { tournament: { lineup_locked_at: '2026-12-21T14:00:00Z' } }, 'The lineup of Lakeside Cup was locked');
    // A score is enough: the round's own status can still say upcoming.
    const scored = { scores: [{ round_event_id: R(2), round_id: null, entered_total: 74 }] };
    await refused(await plan({ format: '6c5' }), scored, 'Round 2 of Lakeside Cup started after this card was made. Nothing was changed.');
    await refused(await plan({ rounds: [{ round: 2, date: null, first_tee: '09:00' }] }), scored, 'Round 2 of Lakeside Cup started');
    await refused(await plan({ format: '6c5' }), { lineup: SEVEN }, 'The lineup of Lakeside Cup was changed, and has more players than that format plays, after this card was made. Nothing was changed.');
    // A name can still change while a round is on, as the card allows.
    const { sb, tables } = db(underWay);
    live(tables);
    expect(await updateTournamentTool.commit(ctx(sb), await plan({ name: 'Lakeside Classic' }))).toMatchObject({ status: 'completed' });
  });

  it('can be changed on the card', async () => {
    const { sb } = db();
    const p = await updateTournamentTool.plan(ctx(sb), update({ name: 'Lakeside Classic' }));
    expect(p.editable?.map((f) => f.key)).toEqual(['name', 'host', 'kind', 'format', 'course']);
    expect(p.editable?.find((f) => f.key === 'name')?.value).toBe('Lakeside Classic');
    const q = (await updateTournamentTool.revise!(ctx(sb), stored(p), { name: 'Lakeside Open', course: 'Old Elm' })) as StoredProposal;
    expect(fact(q, 'After')).toBe('Lakeside Open · Old Elm, Fairview, OH, for every round');
  });
});

describe('cancel_tournament', () => {
  it('cancels the whole tournament: what stays, and that nobody is told when it does not ask for replies', async () => {
    const { sb, tables, writes } = db();
    live(tables);
    const p = await cancelTournamentTool.plan(ctx(sb), cancel({ reason: 'Course flooded' }));
    expect(writes).toEqual([]);
    expect(p.summary).toBe('Cancel Lakeside Cup, Fri, Jan 22 to Sun 24, 2027.');
    expect(fact(p, 'What happens')).toBe('All 3 rounds stay on the calendar marked cancelled. Nothing is deleted: the lineup, the replies and any linked qualifier or trip are kept.');
    expect(fact(p, 'Reason')).toBe('Course flooded');
    expect(fact(p, 'Told')).toBe('Nobody is notified: this tournament does not ask for replies. Players see it marked cancelled on their calendar.');
    expect(p.undo).toEqual({ window: true, after: 'Restore it in Tournaments with Restore tournament, or ask me.' });
    const r = await cancelTournamentTool.commit(ctx(sb), stored(p));
    expect(a.cancel.mock.calls).toEqual([[T, null, true, 'Course flooded', 4]]);
    expect(r).toMatchObject({ status: 'completed', summary: 'Lakeside Cup is cancelled. It stays on the calendar marked cancelled.', notifications: [] });
    expect(a.remove).not.toHaveBeenCalled();
    expect(a.untrack).not.toHaveBeenCalled();
    a.cancel.mockClear();
    expect(await cancelTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'completed' });
    expect(a.cancel).not.toHaveBeenCalled();
  });

  it('names who is told and the words, in the app and by email', async () => {
    const { sb, tables } = db({ asks: true });
    live(tables);
    const p = await cancelTournamentTool.plan(ctx(sb), cancel({ reason: 'Course flooded' }));
    expect(fact(p, 'Told (1)')).toBe('Avery Lane');
    expect(fact(p, 'Will not be told')).toBe('Blake Ortiz (no account yet)');
    expect(fact(p, 'In the app they see')).toBe('Cancelled: Lakeside Cup\nFri, Jan 22 at 8:00 AM at Birch Hollow — Course flooded');
    expect(fact(p, 'By e-mail they get')).toContain('Event cancelled: Lakeside Cup\nThis event has been cancelled. Fri, Jan 22 at 8:00 AM at Birch Hollow — Course flooded');
    expect(p.delivery?.note).toContain('One notice for the whole tournament. It gives the day of the first round.');
    expect(p.undo?.after).toBe('Restore it in Tournaments with Restore tournament, or ask me. People already told stay told.');
    expect(await cancelTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ notifications: [{ channel: 'in_app', recipients: 1, to: ['Avery Lane'] }, { channel: 'email', recipients: 1 }] });
    // Asking for replies with nobody invited tells the whole active team, as the app does.
    const all = db({ asks: true, attendance: [] });
    expect(fact(await cancelTournamentTool.plan(ctx(all.sb), cancel()), 'Told (1)')).toBe('The whole active team: Avery Lane');
  });

  it('cancels one round, with that round’s own title', async () => {
    const { sb, tables } = db({ asks: true });
    live(tables);
    const p = await cancelTournamentTool.plan(ctx(sb), cancel({ round: 2 }));
    expect(p.summary).toBe('Cancel round 2 of Lakeside Cup, Sat, Jan 23.');
    expect(fact(p, 'In the app they see')).toBe('Cancelled: Lakeside Cup · R2\nSat, Jan 23 at 8:00 AM at Birch Hollow');
    expect(fact(p, 'What happens')).toBe('Round 2 stays on the calendar marked cancelled. The other rounds stay on. Nothing is deleted.');
    await cancelTournamentTool.commit(ctx(sb), stored(p));
    expect(a.cancel.mock.calls).toEqual([[T, R(2), true, null, 4]]);
  });

  it('refuses a round that has started or has scores, and one already cancelled', async () => {
    const plan = (o: Parameters<typeof db>[0], i: Partial<CancelInput> = {}) => cancelTournamentTool.plan(ctx(db(o).sb), cancel(i));
    await expect(plan({ round: (n) => (n === 1 ? { status: 'final' } : {}) })).rejects.toThrow('Round 1 has started, so Lakeside Cup cannot be cancelled as a whole. A round still to come can be: ask the coach which.');
    await expect(plan({ scores: [{ round_event_id: R(2), round_id: null, entered_total: 74 }] }, { round: 2 })).rejects.toThrow('Round 2 has scores, so it cannot be cancelled.');
    await expect(plan({ event: () => ({ status: 'cancelled' }) })).rejects.toThrow('Lakeside Cup is already cancelled.');
    await expect(plan({}, { round: 5 })).rejects.toThrow('Lakeside Cup has 3 rounds.');
    await expect(plan({}, { action: 'restore' })).rejects.toThrow('Lakeside Cup is not cancelled.');
  });

  it('restores, tells nobody and says so, and refuses an order that no longer works', async () => {
    const { sb, tables } = db({ asks: true, event: () => ({ status: 'cancelled' }) });
    live(tables);
    const p = await cancelTournamentTool.plan(ctx(sb), cancel({ action: 'restore' }));
    expect(p.action).toBe('Restore a tournament');
    expect(fact(p, 'Told')).toBe('Nobody. The app does not tell players that it is back on: send them a message if they were told it was off.');
    expect(p.recipients).toEqual([]);
    expect(p.undo).toEqual({ window: true, after: 'Cancel it again in Tournaments, or ask me.' });
    expect(await cancelTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'completed', summary: 'Lakeside Cup is back on. Nobody was told.' });
    expect(a.cancel.mock.calls).toEqual([[T, null, false, null, 4]]);
    const moved = db({ event: (n) => (n === 2 ? { status: 'cancelled', start_time: '2027-01-26T13:00:00+00:00' } : {}) });
    await expect(cancelTournamentTool.plan(ctx(moved.sb), cancel({ action: 'restore', round: 2 }))).rejects.toThrow('Round 3 now comes before round 2. Move one of them first, then restore.');
  });

  it('refuses when the notice would no longer say what was approved, and passes the app’s own refusal on', async () => {
    const { sb, tables } = db({ asks: true });
    live(tables);
    const p = await cancelTournamentTool.plan(ctx(sb), cancel());
    tables.golf_events!.rows![0]!.start_time = '2027-01-22T15:00:00+00:00';
    expect(await cancelTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'failed', error: 'card_out_of_date', summary: expect.stringMatching(/Nothing was cancelled and nobody was told\. Ask again\.$/) });
    expect(a.cancel).not.toHaveBeenCalled();
    const b = db();
    const q = await cancelTournamentTool.plan(ctx(b.sb), cancel());
    a.cancel.mockResolvedValue({ success: false, code: 'round_has_scores', error: 'This round has scores, so it can’t be cancelled.' });
    expect(await cancelTournamentTool.commit(ctx(b.sb), stored(q))).toMatchObject({ status: 'failed', retryable: false, summary: 'This round has scores, so it can’t be cancelled. Nothing was cancelled and nobody was told.' });
  });

  it('the words on the cards are the ones the app sends, and no delete is imported', () => {
    const read = (f: string) => readFileSync(resolve(process.cwd(), f), 'utf8');
    const action = read('src/app/golf/actions/tournaments-calendar.ts');
    expect(action).toContain('title: rid ? ev.title : t.name');
    expect(action).toContain('notifies: ev.requires_rsvp === true');
    expect(action).toContain('if (moved) await rsvp.notifyEventUpdate(id.data, g.supabase);');
    expect(read('src/lib/calendar/rsvp.ts')).toContain('title: `Event updated: ${event.title}`');
    expect(read('src/lib/coachhelm/v3/chat/tasks/tournament-edit-tasks.ts')).not.toMatch(/deleteTournament|untrackTournament/);
  });
});
