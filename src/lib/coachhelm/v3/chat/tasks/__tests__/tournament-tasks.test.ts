/**
 * create_tournament (21 Dec 2026): a tournament from Ask, through the action the Tournaments screen creates with. Fake
 * clients and a mocked action; names are synthetic. The card is read back as the coach reads it, because the card is the promise.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const a = vi.hoisted(() => ({ create: vi.fn(), workspace: vi.fn(), verifyTeamAccess: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-calendar', () => ({ createTournamentFromCalendar: a.create }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn(), deleteGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/v3/qualifying', () => ({ confirmQualifierSelection: vi.fn(), advanceSelectionState: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ updateQualifierStatus: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/qualifying/loader', () => ({ loadQualifyingWorkspace: a.workspace }));
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyTeamAccess: a.verifyTeamAccess }));

import type { QualifyingWorkspace, SelectionCandidate } from '@/lib/coachhelm/v3/qualifying/types';
import { AVERY, BLAKE, COACH_ID, OTHER_TEAM, STRANGER, TEAM, coachWho, fakeSb, playerWho, toolCtx, type FakeTable } from '../../context/__tests__/fake-sb';
import type { StoredProposal } from '../kit';
import { createTournamentTool, type CreateInput } from '../tournament-tasks';

const Q = '30000000-0000-4000-8000-000000000001';
const ELM = '50000000-0000-4000-8000-000000000001';
const ELM_EAST = '50000000-0000-4000-8000-000000000002';
const BIRCH = '50000000-0000-4000-8000-000000000003';
const T = '70000000-0000-4000-8000-000000000001';
const R1 = '80000000-0000-4000-8000-000000000001';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const input = (over: Partial<CreateInput> = {}): CreateInput => ({
  name: 'Sandhills Invitational', start_date: '2027-01-22', end_date: '2027-01-24', round_dates: null, tee_times: null, start_type: null,
  course: 'Birch Hollow', course_id: null, course_as_typed: null, format: null, kind: null, host: null, notes: null,
  qualifier_id: null, lineup_player_ids: null, no_lineup: null, invite: null, reply_by: null, ...over,
});
const fact = (p: StoredProposal, label: string) => p.facts.find((f) => f.label === label)?.value;
const labels = (p: StoredProposal) => p.facts.map((f) => f.label);
/** What the ledger hands back: the card as JSON, under the key the engine made unique to this request. */
const stored = (p: StoredProposal, key = 'card-1') => ({ ...(JSON.parse(JSON.stringify(p)) as StoredProposal), idempotency_key: key });

const cand = (id: string, first: string, last: string, over: Partial<SelectionCandidate> = {}): SelectionCandidate => ({ player_id: id, player_first_name: first, player_last_name: last, rounds_completed: 2, total_score: 144, total_to_par: 0, leaderboard_rank: 1, selection: null, is_top_score_slot: true, ...over });
const pick = (type: 'top_score' | 'coach_pick') => ({ selection_type: type, coach_reasoning: 'Steady' }) as never;
const ws = (over: Partial<QualifyingWorkspace> = {}): QualifyingWorkspace => ({
  qualifier_id: Q, team_id: TEAM, name: 'Winter qualifier', start_date: '2026-12-12', end_date: '2026-12-13', status: 'completed', selection_state: 'selected',
  selection_slots_total: 2, selection_slots_coach_pick: 1, target_tournament_id: null,
  candidates: [cand(AVERY, 'Avery', 'Lane', { selection: pick('top_score') }), cand(BLAKE, 'Blake', 'Ortiz', { leaderboard_rank: 2, is_top_score_slot: false, selection: pick('coach_pick') })],
  coach_picks_complete: true, tie_at_cut: null, rounds_owed: 0, ...over,
});
const qrow = (over: Record<string, unknown> = {}) => ({ id: Q, team_id: TEAM, name: 'Winter qualifier', status: 'completed', selection_state: 'selected', selection_slots_total: 2, selection_slots_coach_pick: 1, target_tournament_id: null, ...over });
const course = (id: string, name: string, city: string, state: string, over: Record<string, unknown> = {}) => ({ id, name, city, state, normalized_name: name.toLowerCase(), deleted_at: null, ...over });

const db = (over: Record<string, FakeTable> = {}) =>
  fakeSb({
    golf_courses: { rows: [course(BIRCH, 'Birch Hollow', 'Pinehurst', 'NC'), course(ELM, 'Old Elm', 'Fairview', 'OH'), course(ELM_EAST, 'Old Elm East', 'Dayton', 'OH')] },
    golf_qualifiers: { rows: [qrow()] },
    golf_players: { rows: [{ id: AVERY, user_id: 'u-avery' }, { id: BLAKE, user_id: null }] },
    golf_tournaments: { rows: [] },
    golf_tournament_rounds: { rows: [] },
    golf_events: { rows: [] },
    golf_team_settings: { rows: [{ team_id: TEAM, timezone: 'America/New_York' }] },
    ...over,
  });
const ctx = (sb: unknown) => toolCtx(sb, coachWho());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  for (const f of Object.values(a)) f.mockReset();
  a.verifyTeamAccess.mockResolvedValue({ allowed: true, reason: 'coach', coachId: 'c' });
  a.workspace.mockResolvedValue(ws());
  a.create.mockResolvedValue({ success: true, data: { tournamentId: T, version: 1, replayed: false, rounds: [{ roundNumber: 1, eventId: R1 }] } });
});
afterEach(() => vi.useRealTimers());

describe('create_tournament: the card', () => {
  it('writes nothing, and says the days, every round, the course, the format it assumed, and that nobody is told', async () => {
    const { sb, writes } = db();
    const p = await createTournamentTool.plan(ctx(sb), input());
    expect(writes).toEqual([]);
    expect(a.create).not.toHaveBeenCalled();
    expect(p.summary).toBe('Sandhills Invitational, Fri, Jan 22 to Sun 24, 2027, at Birch Hollow.');
    expect(fact(p, 'Tournament')).toBe('Sandhills Invitational');
    expect(fact(p, 'Dates')).toBe('Fri, Jan 22 to Sun 24, 2027');
    expect(fact(p, 'Rounds (3)')).toBe('Round 1: Fri, Jan 22, no time yet\nRound 2: Sat, Jan 23, no time yet\nRound 3: Sun, Jan 24, no time yet');
    expect(fact(p, 'Course')).toBe('Birch Hollow, Pinehurst, NC');
    expect(p.facts.find((f) => f.label === 'Format')).toEqual({ label: 'Format', value: 'Stroke play, 5 play and 4 count, 18 holes a round', source: 'The usual format. Tell me if it is another.' });
    expect(fact(p, 'Lineup')).toBe('None yet. Set it on the tournament, or ask me.');
    expect(fact(p, 'Told')).toBe('Nobody. Players see the rounds on the team calendar.');
    expect(p.notifications).toEqual(['Nobody is told.']);
    expect(p.recipients).toEqual([]);
    expect(p.delivery).toBeNull();
    expect(p.visible_to).toBe('team');
    expect(p.undo).toEqual({ window: true, after: 'Cancel it or change it in Tournaments, or ask me.' });
    expect(p.lands).toEqual({ kind: 'event', home: '/golf/dashboard/calendar', day: '2027-01-22' });
    expect(labels(p)).not.toContain('Check first');
  });

  it('a round with no time given is a gap in the list, and the day after keeps its own', async () => {
    const { sb } = db();
    const days = { end_date: '2027-01-23', round_dates: ['2027-01-22', '2027-01-22', '2027-01-23'], tee_times: ['08:30', null, '08:30'], start_type: 'shotgun' as const };
    expect(createTournamentTool.input.safeParse(input(days)).success).toBe(true);
    const p = await createTournamentTool.plan(ctx(sb), input(days));
    expect(fact(p, 'Rounds (3)')).toBe('Round 1: Fri, Jan 22, 8:30 AM shotgun\nRound 2: Fri, Jan 22, no time yet\nRound 3: Sat, Jan 23, 8:30 AM shotgun');
  });

  it('takes a first tee per round, two rounds on one day, and a shotgun', async () => {
    const { sb } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ end_date: '2027-01-23', round_dates: ['2027-01-22', '2027-01-22', '2027-01-23'], tee_times: ['08:00', '13:30'], start_type: 'shotgun', kind: 'conference', host: 'Lakeside', notes: 'Meet at six.' }));
    expect(fact(p, 'Rounds (3)')).toBe('Round 1: Fri, Jan 22, 8:00 AM shotgun\nRound 2: Fri, Jan 22, 1:30 PM shotgun\nRound 3: Sat, Jan 23, no time yet');
    expect(fact(p, 'On the calendar')).toBe('A round with a time is put in for 5 hours.');
    expect(fact(p, 'Kind')).toBe('Conference');
    expect(fact(p, 'Host')).toBe('Lakeside');
    expect(fact(p, 'Notes on each round')).toBe('Meet at six.');
    await createTournamentTool.commit(ctx(sb), stored(p));
    const sent = a.create.mock.calls[0]![0];
    expect(sent.rounds).toEqual([
      { date: '2027-01-22', startAt: '2027-01-22T13:00:00.000Z', endAt: null, allDay: false, startType: 'shotgun' },
      { date: '2027-01-22', startAt: '2027-01-22T18:30:00.000Z', endAt: null, allDay: false, startType: 'shotgun' },
      { date: '2027-01-23', startAt: '2027-01-23T00:00:00+00:00', endAt: null, allDay: true, startType: 'shotgun' },
    ]);
    expect(sent).toMatchObject({ eventKind: 'conference', host: 'Lakeside', description: 'Meet at six.' });
  });

  it('refuses days that do not add up, in words that can be put right', async () => {
    const { sb } = db();
    const plan = (over: Partial<CreateInput>) => createTournamentTool.plan(ctx(sb), input(over));
    await expect(plan({ end_date: '2027-01-20' })).rejects.toThrow('The last day is before the first day.');
    await expect(plan({ end_date: '2027-01-30' })).rejects.toThrow('A tournament has up to 6 rounds, and those dates make 9. Say which days have a round.');
    await expect(plan({ round_dates: ['2027-01-22', '2027-01-23'] })).rejects.toThrow('The round days do not match the first and last day.');
    await expect(plan({ tee_times: ['08:00', '08:00', '08:00', '08:00'] })).rejects.toThrow('There are 4 tee times for 3 rounds.');
    await expect(plan({ end_date: '2027-01-22', round_dates: ['2027-01-22', '2027-01-22'], tee_times: ['13:00', '08:00'] })).rejects.toThrow('Rounds go in order: round 2 cannot start before round 1.');
  });

  it('says a date in the past, and never invites anyone to one', async () => {
    const { sb } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ start_date: '2026-11-06', end_date: '2026-11-07' }));
    expect(fact(p, 'Check first')).toBe('These dates are in the past.');
    // The card draws the check at its top, so the note under it does not say it again.
    expect(p.visible_note).toMatch(/^Players see the rounds/);
    const begun = await createTournamentTool.plan(ctx(sb), input({ start_date: '2026-12-20', end_date: '2026-12-22' }));
    expect(fact(begun, 'Check first')).toBe('Round 1 is on a day that has passed.');
    await expect(createTournamentTool.plan(ctx(sb), input({ start_date: '2026-11-06', end_date: '2026-11-07', invite: 'team' }))).rejects.toThrow(/cannot be invited to a tournament that has already begun/);
  });

  it('says when it looks like one already there, and when an event holds those days', async () => {
    const { sb } = db({
      golf_tournaments: { rows: [{ id: T, team_id: TEAM, name: 'sandhills invitational', start_date: '2027-01-22', end_date: '2027-01-24' }, { id: 'x', team_id: OTHER_TEAM, name: 'Someone Else Open', start_date: '2027-01-22', end_date: '2027-01-24' }] },
      golf_tournament_rounds: { rows: [{ round_event_id: R1, tournament_id: T, round_number: 1 }] },
      golf_events: { rows: [{ id: R1, team_id: TEAM, title: 'Sandhills Invitational · R1', event_type: 'tournament', start_time: '2027-01-22T00:00:00+00:00', status: 'confirmed' }, { id: 'e2', team_id: TEAM, title: 'Sandhills trip', event_type: 'tournament', start_time: '2027-01-23T00:00:00+00:00', status: 'confirmed' }] },
    });
    const p = await createTournamentTool.plan(ctx(sb), input());
    expect(fact(p, 'Check first')).toBe('sandhills invitational, Fri, Jan 22 to Sun 24, 2027, is already in Tournaments. This adds a second one.\n“Sandhills trip” is on the calendar as a tournament on those days and is not tracked. This adds new rounds beside it; to turn that event into the tournament, open it on the Calendar and switch on Track in Tournaments.');
    expect(fact(p, 'Check first')).not.toMatch(/Someone Else/);
    const other = await createTournamentTool.plan(ctx(sb), input({ name: 'Lakeside Cup' }));
    expect(fact(other, 'Check first')).toMatch(/^sandhills invitational, Fri, Jan 22 to Sun 24, 2027, is on some of the same days\./);
  });

  it('knows the same tournament a few weeks away, and one that was cancelled, which can be restored instead', async () => {
    const mk = (status: string, start: string, end: string) => db({ golf_tournaments: { rows: [{ id: T, team_id: TEAM, name: 'Sandhills Invitational', start_date: start, end_date: end }] }, golf_tournament_rounds: { rows: [{ round_event_id: R1, tournament_id: T, round_number: 1 }] }, golf_events: { rows: [{ id: R1, team_id: TEAM, title: 'Sandhills Invitational · R1', event_type: 'tournament', start_time: `${start}T00:00:00+00:00`, status }] } });
    const near = await createTournamentTool.plan(ctx(mk('confirmed', '2027-02-26', '2027-02-27').sb), input());
    expect(fact(near, 'Check first')).toBe('Sandhills Invitational, Fri, Feb 26 to Sat 27, 2027, is already in Tournaments. This adds a second one.');
    const off = await createTournamentTool.plan(ctx(mk('cancelled', '2027-01-22', '2027-01-24').sb), input());
    expect(fact(off, 'Check first')).toBe('Sandhills Invitational, Fri, Jan 22 to Sun 24, 2027, is already in Tournaments, cancelled. It can be restored instead of adding a second one.');
    const lastYear = await createTournamentTool.plan(ctx(mk('confirmed', '2026-01-23', '2026-01-25').sb), input());
    expect(fact(lastYear, 'Check first')).toBeUndefined();
  });

  it('refuses a day that does not exist', async () => {
    const { sb } = db();
    await expect(createTournamentTool.plan(ctx(sb), input({ start_date: '2027-02-30', end_date: null }))).rejects.toThrow('2027-02-30 is not a date.');
  });

  it('is a coach’s, and a failed read makes no card', async () => {
    const { sb } = db();
    await expect(createTournamentTool.plan(toolCtx(sb, playerWho(), 'player'), input())).rejects.toThrow('Only a coach can do that.');
    const down = db({ golf_tournaments: { error: { message: 'timeout' } } });
    await expect(createTournamentTool.plan(ctx(down.sb), input())).rejects.toThrow(/could not be read just now/);
  });
});

describe('create_tournament: the course', () => {
  it('takes an exact name and names the near ones, never guesses between two, and says a name the library does not have', async () => {
    const { sb } = db();
    const exact = await createTournamentTool.plan(ctx(sb), input({ course: 'old elm' }));
    expect(fact(exact, 'Course')).toBe('Old Elm, Fairview, OH. The library also has Old Elm East, Dayton, OH.');
    await expect(createTournamentTool.plan(ctx(sb), input({ course: 'Elm' }))).rejects.toThrow(`2 courses in the library match “Elm”: Old Elm, Fairview, OH [course ${ELM}]; Old Elm East, Dayton, OH [course ${ELM_EAST}]. Ask the coach which one and pass its course_id, or course_as_typed if it is neither.`);
    const chosen = await createTournamentTool.plan(ctx(sb), input({ course: 'Elm', course_id: ELM_EAST }));
    expect(fact(chosen, 'Course')).toBe('Old Elm East, Dayton, OH');
    const only = await createTournamentTool.plan(ctx(sb), input({ course: 'Birch' }));
    expect(fact(only, 'Course')).toBe('Birch Hollow, Pinehurst, NC. The only match for “Birch” in the course library.');
    const typed = await createTournamentTool.plan(ctx(sb), input({ course: 'Quail Point' }));
    expect(fact(typed, 'Course')).toBe('Quail Point. It is not in the course library, so it is saved as typed, with no tees or pars.');
    await expect(createTournamentTool.plan(ctx(sb), input({ course: 'Birch Hollow Golf Club' }))).rejects.toThrow(/^“Birch Hollow Golf Club” is not in the course library by that name\. Close to it: Birch Hollow, Pinehurst, NC \[course /);
    const none = await createTournamentTool.plan(ctx(sb), input({ course: 'Birch Hollow Golf Club', course_as_typed: true }));
    expect(fact(none, 'Course')).toMatch(/^Birch Hollow Golf Club\. It is not in the course library/);
    await expect(createTournamentTool.plan(ctx(sb), input({ course: null }))).rejects.toThrow('Ask the coach which course it is played on.');
  });

  it('finds the full name among many that contain it, and asks for more when none is the full name', async () => {
    const many = Array.from({ length: 12 }, (_, i) => course(`50000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`, `Elm Run ${String.fromCharCode(65 + i)}`, 'Fairview', 'OH'));
    const { sb } = db({ golf_courses: { rows: [...many, course(ELM, 'Elm Run', 'Dayton', 'OH')] } });
    expect(fact(await createTournamentTool.plan(ctx(sb), input({ course: 'Elm Run' })), 'Course')).toMatch(/^Elm Run, Dayton, OH\. The library also has .* and others\.$/);
    await expect(createTournamentTool.plan(ctx(sb), input({ course: 'Elm' }))).rejects.toThrow('More than 8 courses in the library match “Elm”. Ask the coach for the full name or the town.');
  });

  it('two courses with the same name are always a question', async () => {
    const { sb } = db({ golf_courses: { rows: [course(ELM, 'Old Elm', 'Fairview', 'OH'), course(ELM_EAST, 'Old Elm', 'Salem', 'OR')] } });
    await expect(createTournamentTool.plan(ctx(sb), input({ course: 'Old Elm' }))).rejects.toThrow(/^2 courses in the library match “Old Elm”: .*Fairview, OH.*Salem, OR/);
  });
});

describe('create_tournament: from a qualifier', () => {
  it('carries a confirmed squad into a draft lineup, in the board’s order, and links the qualifier', async () => {
    const { sb } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q }));
    expect(fact(p, 'From')).toBe('Winter qualifier, Sat, Dec 12 to Sun 13, 2026. Its squad is confirmed.');
    expect(fact(p, 'Lineup (2 of 5)')).toBe('1. Avery Lane (on score)\n2. Blake Ortiz (coach’s pick)');
    expect(fact(p, 'Who sees the lineup')).toBe('Coaches only, until you publish it.');
    expect(p.affects.map((x) => x.label)).toEqual(['Avery Lane', 'Blake Ortiz']);
    expect(p.visual).toEqual({ kind: 'lineup', seats: [{ slot: 1, name: 'Avery Lane', alternate: false, id: AVERY, role: 'lineup' }, { slot: 2, name: 'Blake Ortiz', alternate: false, id: BLAKE, role: 'lineup' }], tournament: { id: '', name: 'Sandhills Invitational', date: '2027-01-22', end: '2027-01-24' }, replaces: [] });
    const r = await createTournamentTool.commit(ctx(sb), stored(p));
    expect(a.create.mock.calls[0]![0]).toMatchObject({ teamId: TEAM, qualifierId: Q, entries: [{ playerId: AVERY, role: 'lineup', slot: 1 }, { playerId: BLAKE, role: 'lineup', slot: 2 }], requiresRsvp: false, attendeeIds: [] });
    expect(r.summary).toBe('Sandhills Invitational is in Tournaments and on the calendar, Fri, Jan 22 to Sun 24, 2027. The lineup is saved as a draft: players see it when you publish it.');
  });

  it('carries a finished qualifier that is not confirmed, and says so', async () => {
    const { sb } = db();
    a.workspace.mockResolvedValue(ws({ selection_state: 'closed', candidates: [cand(AVERY, 'Avery', 'Lane'), cand(BLAKE, 'Blake', 'Ortiz', { leaderboard_rank: 2, is_top_score_slot: false })] }));
    const p = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q }));
    expect(fact(p, 'From')).toBe('Winter qualifier, Sat, Dec 12 to Sun 13, 2026. It is finished, but its squad is not confirmed yet. 1 coach’s pick is still to be made.');
    expect(fact(p, 'Lineup (1 of 5)')).toBe('1. Avery Lane (on score)');
    const invited = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q, invite: 'lineup' }));
    expect(fact(invited, 'Check first')).toBe('The squad is not confirmed, so this invitation is how these players find out they are going.');
  });

  it('a qualifier still being played is linked and picks nobody', async () => {
    const { sb } = db();
    a.workspace.mockResolvedValue(ws({ selection_state: 'scoring', status: 'in_progress', rounds_owed: 3, candidates: [cand(AVERY, 'Avery', 'Lane')] }));
    const p = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q }));
    expect(fact(p, 'From')).toBe('Winter qualifier, Sat, Dec 12 to Sun 13, 2026. It is still being played, so nobody is picked from it yet.');
    expect(fact(p, 'Lineup')).toBe('None yet. Set it on the tournament, or ask me.');
    await createTournamentTool.commit(ctx(sb), stored(p));
    expect(a.create.mock.calls[0]![0]).toMatchObject({ qualifierId: Q });
    expect(a.create.mock.calls[0]![0]).not.toHaveProperty('entries');
  });

  it('never breaks a tie at the cut: it names who is level and what to do', async () => {
    const { sb } = db();
    const tied = ws({ selection_state: 'closed', selection_slots_coach_pick: 0, selection_slots_total: 1, tie_at_cut: { places: 1, chosen: 0 }, candidates: [cand(AVERY, 'Avery', 'Lane', { tied_at_cut: true, is_top_score_slot: false }), cand(BLAKE, 'Blake', 'Ortiz', { tied_at_cut: true, is_top_score_slot: false })] });
    a.workspace.mockResolvedValue(tied);
    await expect(createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q }))).rejects.toThrow('Avery Lane and Blake Ortiz are level at the cut in Winter qualifier, with 1 place to give. Ask the coach who goes: they can give the place on the Qualifiers screen, or name the players here (lineup_player_ids), or add the tournament with no lineup yet (no_lineup).');
    const named = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q, lineup_player_ids: [BLAKE] }));
    expect(fact(named, 'Lineup (1 of 5)')).toBe('1. Blake Ortiz');
    const none = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q, no_lineup: true }));
    expect(fact(none, 'Lineup')).toBe('None yet. Set it on the tournament, or ask me.');
  });

  it('refuses a qualifier that already picks for another event, naming it, and one that is not this team’s', async () => {
    const linked = db({ golf_qualifiers: { rows: [qrow({ target_tournament_id: R1 })] }, golf_tournament_rounds: { rows: [{ round_event_id: R1, tournament_id: T, round_number: 1 }] }, golf_tournaments: { rows: [{ id: T, team_id: TEAM, name: 'Lakeside Cup', start_date: '2027-03-05', end_date: '2027-03-06' }] } });
    await expect(createTournamentTool.plan(ctx(linked.sb), input({ qualifier_id: Q }))).rejects.toThrow('Winter qualifier already picks the squad for Lakeside Cup, and a qualifier picks for one tournament. Leave qualifier_id out, and name the players in lineup_player_ids if the coach wants the same ones.');
    const theirs = db({ golf_qualifiers: { rows: [qrow({ team_id: OTHER_TEAM })] } });
    await expect(createTournamentTool.plan(ctx(theirs.sb), input({ qualifier_id: Q }))).rejects.toThrow(/not one of your team’s/);
  });

  it('puts the one player over the format’s number in as the alternate, and asks when there are more', async () => {
    const extra = ['1', '2', '3', '4', '5'].map((n) => ({ id: `90000000-0000-4000-8000-00000000000${n}`, name: `Casey Reed${n}`, first_name: 'Casey', last_name: `Reed${n}`, graduation_year: null }));
    const who = { ...coachWho(), roster: [...coachWho().roster, ...extra] };
    const { sb } = db();
    const ids = [AVERY, BLAKE, ...extra.map((p) => p.id)];
    const p = await createTournamentTool.plan(toolCtx(sb, who), input({ lineup_player_ids: ids.slice(0, 6) }));
    expect(fact(p, 'Lineup (5 of 5)')).toMatch(/^1\. Avery Lane\n2\. Blake Ortiz\n[\s\S]*5\. Casey Reed3\nAlternate: Casey Reed4$/);
    expect(p.facts.find((f) => f.label === 'Alternate')?.value).toBe('Casey Reed4, because this format plays 5.');
    await expect(createTournamentTool.plan(toolCtx(sb, who), input({ lineup_player_ids: ids }))).rejects.toThrow('That is 7 players, and this format plays 5 with 1 alternate. Ask the coach who plays, then pass lineup_player_ids in playing order.');
    const six = await createTournamentTool.plan(toolCtx(sb, who), input({ format: '6c5', lineup_player_ids: ids }));
    expect(fact(six, 'Lineup (6 of 6)')).toMatch(/Alternate: Casey Reed5$/);
    await expect(createTournamentTool.plan(ctx(sb), input({ lineup_player_ids: [AVERY, AVERY] }))).rejects.toThrow('Avery Lane is in the lineup twice.');
    await expect(createTournamentTool.plan(ctx(sb), input({ lineup_player_ids: [STRANGER] }))).rejects.toThrow('That player is not on your active roster.');
  });

  it('an individual entry has players and no seats', async () => {
    const { sb } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ format: 'individual', qualifier_id: Q }));
    expect(fact(p, 'Playing (2)')).toBe('Avery Lane (on score)\nBlake Ortiz (coach’s pick)');
    await createTournamentTool.commit(ctx(sb), stored(p));
    expect(a.create.mock.calls[0]![0].entries).toEqual([{ playerId: AVERY, role: 'individual', slot: null }, { playerId: BLAKE, role: 'individual', slot: null }]);
  });

  it('a picked player who withdrew is named as not carried, with the reason', async () => {
    const { sb } = db();
    a.workspace.mockResolvedValue(ws({ candidates: [cand(AVERY, 'Avery', 'Lane', { selection: pick('top_score') }), cand(BLAKE, 'Blake', 'Ortiz', { selection: pick('coach_pick'), out: 'withdrawn' })] }));
    expect(fact(await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q })), 'Not carried over')).toBe('Blake Ortiz: withdrew.');
  });

  it('names a picked player who has left the roster instead of dropping them quietly', async () => {
    const { sb } = db();
    a.workspace.mockResolvedValue(ws({ candidates: [cand(AVERY, 'Avery', 'Lane', { selection: pick('top_score') }), cand(STRANGER, 'Casey', 'Reed', { leaderboard_rank: 2, is_top_score_slot: false, selection: pick('coach_pick') })] }));
    const p = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q }));
    expect(fact(p, 'Not carried over')).toBe('Casey Reed: no longer on your active roster.');
    expect(fact(p, 'Lineup (1 of 5)')).toBe('1. Avery Lane (on score)');
  });
});

describe('create_tournament: invitations', () => {
  it('invites only when asked, by name, with the app’s own words and the reply day', async () => {
    const { sb } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ qualifier_id: Q, invite: 'lineup', reply_by: '2027-01-08' }));
    expect(fact(p, 'Told (1)')).toBe('Avery Lane');
    expect(fact(p, 'Will not be told')).toBe('Blake Ortiz (no account yet)');
    expect(fact(p, 'Replies')).toBe('Asked for each round, by Fri, Jan 8');
    expect(fact(p, 'They see')).toBe('You’re invited: Sandhills Invitational\nFri, Jan 22 to Sun 24 at Birch Hollow. Reply for each round.');
    expect(p.recipients).toEqual([{ id: AVERY, name: 'Avery Lane', role: 'player' }]);
    expect(p.not_reached).toEqual([{ id: BLAKE, name: 'Blake Ortiz', role: 'player', reason: 'no account yet' }]);
    expect(p.delivery).toMatchObject({ channels: ['push', 'in_app', 'email'], variants: [{ channel: 'in_app', title: 'You’re invited: Sandhills Invitational', body: 'Fri, Jan 22 to Sun 24 at Birch Hollow. Reply for each round.' }], note: expect.stringContaining('RSVP needed: Sandhills Invitational') });
    expect(p.undo?.after).toBe('Cancel it or change it in Tournaments, or ask me. Players already invited stay told.');
    const r = await createTournamentTool.commit(ctx(sb), stored(p));
    expect(a.create.mock.calls[0]![0]).toMatchObject({ requiresRsvp: true, rsvpDeadline: '2027-01-09T04:59:00.000Z', attendeeIds: [AVERY, BLAKE] });
    expect(r).toMatchObject({ status: 'completed', summary: expect.stringMatching(/1 player is being invited\.$/), notifications: [{ channel: 'push', recipients: 1, status: 'queued', to: ['Avery Lane'] }, { channel: 'in_app', recipients: 1, status: 'queued', to: ['Avery Lane'] }, { channel: 'email', recipients: 1, status: 'queued', to: ['Avery Lane'] }], missed: [{ name: 'Blake Ortiz', reason: 'no account yet' }] });
  });

  it('refuses an invitation with nobody on it and a reply day that cannot work', async () => {
    const { sb } = db();
    await expect(createTournamentTool.plan(ctx(sb), input({ invite: 'lineup' }))).rejects.toThrow('There is no lineup to invite yet. Name the players, or invite the whole team.');
    await expect(createTournamentTool.plan(ctx(sb), input({ invite: 'team', reply_by: '2027-01-23' }))).rejects.toThrow('The reply day has to be on or before the first round.');
    await expect(createTournamentTool.plan(ctx(sb), input({ invite: 'team', reply_by: '2026-12-01' }))).rejects.toThrow('The reply day has already passed.');
    const team = await createTournamentTool.plan(ctx(sb), input({ invite: 'team' }));
    expect(fact(team, 'Replies')).toBe('Asked for each round');
  });

  it('a card confirmed late invites nobody to a tournament that has begun, or to one whose reply day has passed', async () => {
    const { sb } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ invite: 'team', reply_by: '2027-01-08' }));
    vi.setSystemTime(new Date('2027-01-10T15:00:00Z'));
    expect(await createTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'failed', summary: expect.stringContaining('The reply day on this card has passed. Nothing was saved and nobody was told.') });
    vi.setSystemTime(new Date('2027-01-25T15:00:00Z'));
    expect(await createTournamentTool.commit(ctx(sb), stored(p))).toMatchObject({ status: 'failed', summary: expect.stringContaining('has begun since this card was made') });
    expect(a.create).not.toHaveBeenCalled();
  });

  it('the words on the card are the ones the action sends', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/app/golf/actions/tournaments-calendar.ts'), 'utf8');
    expect(src).toContain("const message = `${range}${where ? ` at ${where}` : ''}. Reply for each round.`;");
    expect(src).toContain('title: `You’re invited: ${v.name}`, message');
    expect(src).toContain('fanOutEventInvitation(fan)');
  });
});

describe('create_tournament: the write', () => {
  const card = async (sb: unknown, over: Partial<CreateInput> = {}) => stored(await createTournamentTool.plan(ctx(sb), input(over)));

  it('sends what the card showed, once, under an id made from this card’s key', async () => {
    const { sb } = db();
    const p = await card(sb);
    const r = await createTournamentTool.commit(ctx(sb), p);
    expect(a.create).toHaveBeenCalledTimes(1);
    const sent = a.create.mock.calls[0]![0];
    expect(sent.requestId).toMatch(UUID);
    expect(sent).toEqual({ teamId: TEAM, requestId: sent.requestId, name: 'Sandhills Invitational', courseId: BIRCH, format: '5c4', holesPerRound: 18, eventKind: 'regular', requiresRsvp: false, attendeeIds: [], rounds: ['22', '23', '24'].map((d) => ({ date: `2027-01-${d}`, startAt: `2027-01-${d}T00:00:00+00:00`, endAt: null, allDay: true, startType: 'tee_times' })) });
    expect(r).toMatchObject({ status: 'completed', created: [{ kind: 'tournament', count: 1, id: T, href: `/golf/dashboard/tournaments/${T}`, label: 'Sandhills Invitational' }], notifications: [] });
    await createTournamentTool.commit(ctx(sb), p);
    expect(a.create.mock.calls[1]![0].requestId).toBe(sent.requestId);
    await createTournamentTool.commit(ctx(sb), { ...p, idempotency_key: 'card-2' });
    expect(a.create.mock.calls[2]![0].requestId).not.toBe(sent.requestId);
    expect(COACH_ID).toBeTruthy();
  });

  it('a second commit of a card that landed reports it and writes nothing', async () => {
    const { sb, tables } = db();
    const p = await card(sb);
    a.create.mockImplementation(async (i: { requestId: string }) => {
      tables.golf_tournaments!.rows!.push({ id: T, team_id: TEAM, name: 'Sandhills Invitational', start_date: '2027-01-22', end_date: '2027-01-24', request_id: i.requestId });
      throw new Error('revalidateTag is not available here');
    });
    expect(await createTournamentTool.commit(ctx(sb), p)).toMatchObject({ status: 'completed', created: [{ id: T }] });
    a.create.mockClear();
    expect(await createTournamentTool.commit(ctx(sb), p)).toMatchObject({ status: 'completed', created: [{ id: T }] });
    expect(a.create).not.toHaveBeenCalled();
  });

  it('says nothing was saved only when nothing was, with the app’s reason', async () => {
    const { sb } = db();
    a.create.mockResolvedValueOnce({ success: false, code: 'qualifier_linked', error: 'That qualifier already counts toward another event. Pick another or choose None.' });
    expect(await createTournamentTool.commit(ctx(sb), await card(sb))).toMatchObject({ status: 'failed', retryable: false, summary: 'That qualifier already counts toward another event. Pick another or choose None. Nothing was saved and nobody was told.' });
    a.create.mockResolvedValueOnce({ success: false, code: 'failed', error: 'Couldn’t set up the tournament. Nothing was saved.' });
    expect(await createTournamentTool.commit(ctx(sb), await card(sb))).toMatchObject({ status: 'failed', retryable: true, created: [] });
    expect(await createTournamentTool.commit(ctx(sb), { ...(await card(sb)), input: { nonsense: true } })).toMatchObject({ status: 'failed', retryable: false });
  });

  it('refuses a card that is no longer true: the squad moved, someone left, or the same tournament was added since', async () => {
    const { sb, tables } = db();
    const p = await card(sb, { qualifier_id: Q, invite: 'lineup' });
    a.workspace.mockResolvedValue(ws({ candidates: [cand(BLAKE, 'Blake', 'Ortiz', { selection: pick('top_score') })] }));
    expect(await createTournamentTool.commit(ctx(sb), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date', summary: 'The squad in Winter qualifier changed after this card was made. Nothing was saved and nobody was told. Ask for the tournament again.' });
    a.workspace.mockResolvedValue(ws());
    const smaller = { ...coachWho(), roster: coachWho().roster.slice(0, 1) };
    expect(await createTournamentTool.commit(toolCtx(sb, smaller), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    tables.golf_players!.rows = [{ id: AVERY, user_id: null }, { id: BLAKE, user_id: null }];
    expect(await createTournamentTool.commit(ctx(sb), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    tables.golf_players!.rows = [{ id: AVERY, user_id: 'u-avery' }, { id: BLAKE, user_id: null }];
    tables.golf_tournaments!.rows!.push({ id: T, team_id: TEAM, name: 'Sandhills Invitational', start_date: '2027-01-22', end_date: '2027-01-24', request_id: null });
    expect(await createTournamentTool.commit(ctx(sb), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date', summary: 'Sandhills Invitational was added on those days after this card was made. Nothing was saved and nobody was told. Ask again if you want a second one.' });
    expect(a.create).not.toHaveBeenCalled();
  });
});

describe('create_tournament: changing the card in place', () => {
  it('plans again from the edit, and a new course name replaces the one that was chosen', async () => {
    const { sb, writes } = db();
    const p = await createTournamentTool.plan(ctx(sb), input({ course: 'Elm', course_id: ELM }));
    expect(p.editable?.map((f) => f.key)).toEqual(['name', 'start_date', 'end_date', 'course', 'format', 'kind', 'host', 'invite', 'reply_by', 'notes']);
    expect(p.editable?.find((f) => f.key === 'course')?.value).toBe('Old Elm');
    expect(p.editable?.find((f) => f.key === 'format')?.options?.[0]).toEqual({ value: '5c4', label: '5 play, 4 count' });
    const moved = await createTournamentTool.revise!(ctx(sb), stored(p), { end_date: '2027-01-23' });
    expect(fact(moved as StoredProposal, 'Rounds (2)')).toBeTruthy();
    expect(fact(moved as StoredProposal, 'Course')).toBe('Old Elm, Fairview, OH');
    const there = await createTournamentTool.revise!(ctx(sb), stored(p), { course: 'Birch Hollow' });
    expect(fact(there as StoredProposal, 'Course')).toBe('Birch Hollow, Pinehurst, NC');
    await expect(createTournamentTool.revise!(ctx(sb), stored(p), { course: 'Elm' })).rejects.toThrow('2 courses match “Elm”: Old Elm, Fairview, OH; Old Elm East, Dayton, OH. Type the full name.');
    const split = await createTournamentTool.plan(ctx(sb), input({ end_date: '2027-01-22', round_dates: ['2027-01-22', '2027-01-22'] }));
    expect(split.editable?.map((f) => f.key)).not.toContain('start_date');
    expect(writes).toEqual([]);
  });
});
