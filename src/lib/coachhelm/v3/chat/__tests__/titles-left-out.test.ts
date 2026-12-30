/**
 * A title is typed by a person too: "Maya’s 82" says a name and a score. Where a coach’s Ask reads a title (a task, a trip, an event, a
 * thread, a plan), one that names a player whose data CoachHelm’s AI doesn’t use is not sent. The row stays, says "Title not included",
 * and the read says how many there were. Synthetic people and titles only.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const server = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => server.client }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/actions/messages', () => ({ sendMessage: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => {}) }));
vi.mock('@/lib/coachhelm/ai-consent-admin', () => ({ readAiConsentForUsers: async (ids: readonly string[]) => new Map(ids.map((id) => [id, true])) }));

import { freeWriting } from '../ai-left-out';
import { getDocuments, getPractice } from '../ask-reads';
import type { CoachChatContext } from '../context';
import { getDrillOutcomes } from '../drill-outcomes';
import { getCalendar } from '../engine-reads';
import type { ReadTool, ToolContext } from '../engine/tool';
import { getPlanContents } from '../plan-contents';
import { logServerError } from '@/lib/server-error-logger';
import { PracticeDraftInput, practiceDraft } from '../practice-draft';
import { getClassTimes, getDrillBank, getPlanFormat } from '../practice-reads';
import { getFocusAreas, getOpenTasks, getTeamTravel } from '../read-tools';
import { findThread } from '../readers-direct';
import { toolsFor } from '../registry';
import type { PlayerStatsScreen, QualifierBoardScreen, QualifierListScreen, RoundReviewLoad, ScreenLoaders, StatsRoundRow, TournamentsLoad } from '../screen-loaders';
import { getFocusPractice, getGoals, getTeamSeasonSettings, getTournamentNotes } from '../team-reads';
import { person, pgrst, type Tables } from './pgrst-double';

const ELI = '00000000-0000-4000-8000-000000000001';
const MAYA = '00000000-0000-4000-8000-000000000002';
const NOAH = '00000000-0000-4000-8000-000000000003';
const THREAD = '11111111-1111-4111-8111-111111111111';
const PLAN = '00000000-0000-4000-8000-0000000000a1';
const EVENT = '00000000-0000-4000-8000-0000000000e1';
const DRILL = '00000000-0000-4000-8000-0000000000d1';
const base = { coach_id: 'c1', user_id: 'u1', team_id: 'team-1', team_name: 'Rini University', timezone: 'America/New_York', roster: [person(ELI, 'Eli Brandt'), person(MAYA, 'Maya Ortiz'), person(NOAH, 'Noah Kim')] } as CoachChatContext;
const coach: CoachChatContext = { ...base, ai_left_out: [{ id: MAYA, name: 'Maya Ortiz' }] };

const NAMED = 'Talk about Maya’s 82';
const PLAIN = 'Van leaves at noon';
const NOTE = '1 piece of writing isn’t included: it names a player whose data CoachHelm’s AI doesn’t use.';
const notes = (n: number) => `${n} pieces of writing aren’t included: they name a player whose data CoachHelm’s AI doesn’t use.`;

const db = (tables: Tables) => {
  const { sb } = pgrst(tables);
  Object.assign(sb as object, { rpc: vi.fn(async () => ({ data: [], error: null })) });
  return sb as never;
};
const ctxFor = (who: CoachChatContext, tables: Tables = {}, loaders: ScreenLoaders = {}): ToolContext =>
  ({ sb: db(tables), who, conversationId: 'conv-1', surface: 'ask', loaders, signal: new AbortController().signal, reads: new Map() }) as ToolContext;
const ask = (who: CoachChatContext, name: string, input: unknown, tables?: Tables, loaders?: ScreenLoaders) =>
  (toolsFor('ask', who).find((t) => t.name === name) as ReadTool<unknown>).run(ctxFor(who, tables, loaders), input);

interface Read {
  coverage: string;
  coverage_note: string | null;
}

/** The title that names her is replaced and counted, the other one is sent as typed; with nobody left out both are. */
async function check(read: (who: CoachChatContext) => Promise<unknown>, note: string | null = NOTE) {
  const out = (await read(coach)) as Read;
  const sent = JSON.stringify(out);
  expect(sent).not.toMatch(/\b82\b/);
  expect(sent).toContain('Title not included');
  expect(sent).toContain(PLAIN);
  if (note) {
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toContain(note);
  }
  const whole = JSON.stringify(await read(base));
  expect(whole).toContain(NAMED);
  expect(whole).not.toContain('Title not included');
  expect(whole).not.toContain('isn’t included');
}

const mine = { team_id: 'team-1', is_test: false };
const soon = new Date(Date.now() + 86_400_000).toISOString();
const lately = new Date(Date.now() - 86_400_000).toISOString();
const day = soon.slice(0, 10);

describe('a title that names a left-out player is not sent', () => {
  it('the fixed words stand in for it, and it counts as a piece of writing left out', () => {
    const writing = freeWriting(coach);
    expect([writing.title(NAMED), writing.title(PLAIN), writing.title(null), writing.title('')]).toEqual(['Title not included', PLAIN, null, '']);
    expect(writing.note()).toBe(NOTE);
  });

  it('tasks', () => check((who) => getOpenTasks(db({ golf_tasks: { rows: [NAMED, PLAIN].map((title, i) => ({ id: `t${i}`, title, due_date: day, status: null, ...mine })) } }), who)));

  it('trips', () => check((who) => getTeamTravel(db({ golf_travel_itineraries: { rows: [NAMED, PLAIN].map((event_name, i) => ({ id: `v${i}`, event_name, departure_date: day, notes: null, ...mine })) } }), who)));

  it('focus areas', () => check((who) => getFocusAreas(db({ golf_player_focus_areas: { rows: [NAMED, PLAIN].map((title, i) => ({ id: `f${i}`, player_id: ELI, title, status: 'active' })) } }), who, {})));

  it('the calendar', () =>
    check((who) => getCalendar(db({ golf_events: { rows: [NAMED, PLAIN].map((title, i) => ({ id: `e${i}`, title, event_type: 'other', start_time: soon, all_day: true, ...mine })) }, golf_event_attendance: { rows: [] } }), who, { from: lately, to: new Date(Date.now() + 5 * 86_400_000).toISOString() })));

  it('practices and their plans: a plan listed twice is counted once', () =>
    check(
      (who) =>
        getPractice(
          db({
            golf_events: { rows: [{ id: 'e1', title: PLAIN, event_type: 'practice', start_time: lately, status: 'scheduled', ...mine }] },
            golf_practice_plans: { rows: [{ id: 'p1', event_id: 'e1', title: NAMED, kind: 'event', status: 'draft', updated_at: lately, ...mine }] },
          }),
          who,
          { since_days: 30 },
        ),
      NOTE,
    ));

  it('documents, and the folders they are in', () =>
    check(
      (who) => getDocuments(db({ golf_documents: { rows: [{ id: 'd1', title: PLAIN, folder: NAMED, file_url: 'x', updated_at: lately, ...mine }, { id: 'd2', title: NAMED, folder: null, file_url: 'x', updated_at: lately, ...mine }] } }), who, { limit: 10 }),
      notes(2),
    ));

  it('a folder of several documents is one piece of writing, and what stands in for its name finds nothing', async () => {
    const files = db({ golf_documents: { rows: [0, 1, 2].map((i) => ({ id: `d${i}`, title: PLAIN, folder: NAMED, file_url: 'x', updated_at: lately, ...mine })) } });
    const out = await getDocuments(files, coach, { limit: 10 });
    expect(out.coverage_note).toBe(NOTE);
    const back = await getDocuments(files, coach, { folder: 'Title not included', limit: 10 });
    expect(back.summary).toBe('That folder’s name isn’t included, so ask for its documents without a folder.');
  });

  it('goals', () => check((who) => getGoals(db({ golf_goals: { rows: [NAMED, PLAIN].map((title, i) => ({ id: `g${i}`, player_id: ELI, title, state: 'active', ends_at: soon })) } }), who, { state: 'active', limit: 10 })));

  it('practice toward focus areas, and what each is judged on', () =>
    check(
      (who) =>
        getFocusPractice(
          db({
            golf_player_focus_areas: { rows: [{ id: 'f1', player_id: ELI, title: NAMED, status: 'active' }, { id: 'f2', player_id: ELI, title: PLAIN, status: 'active' }] },
            golf_focus_area_criteria: { rows: [{ focus_area_id: 'f2', player_id: ELI, label: 'Beat Maya’s 82', met: false }] },
          }),
          who,
          { since_days: 30 },
        ),
      notes(2),
    ));

  it('tournament notes', () => check((who) => getTournamentNotes(db({ golf_tournaments: { rows: [NAMED, PLAIN].map((name, i) => ({ id: `n${i}`, name, start_date: day, ...mine })) } }), who, { limit: 5 })));

  it('the team’s own drills', () => check((who) => getDrillBank(db({ golf_team_drills: { rows: [NAMED, PLAIN].map((name, i) => ({ id: `d${i}`, name, area: 'putting', kind: 'team', minutes: 20, archived_at: null, ...mine })) }, golf_drills: { rows: [] } }), who, {})));

  const scored = (who: CoachChatContext) => {
    const round = { iso: lately, holes: 18, score: 74, sgLegs: [0, 0.5, 0, 0], counts: { gir: { made: 6, of: 18 } } } as unknown as StatsRoundRow;
    const page = { rounds: [round, { ...round, iso: '2026-01-10' }] } as unknown as PlayerStatsScreen;
    return getDrillOutcomes(
      db({
        golf_practice_drill_results: { rows: ['d1', 'd2'].flatMap((drill_id) => [ELI, NOAH].map((player_id) => ({ team_id: 'team-1', player_id, drill_id, format: 'points', value: 6, attempts: null, entered_at: lately }))) },
        golf_team_drills: { rows: [NAMED, PLAIN].map((name, i) => ({ team_id: 'team-1', id: `d${i + 1}`, name, area: 'approach', copied_from_drill_id: null })) },
      }),
      who,
      { since_days: 30 },
      async () => page,
    );
  };
  it('drill results: a drill two players scored is counted once', async () => {
    await check(scored);
    const out = await scored(coach);
    expect(out.model_text).toContain('Eli Brandt, Title not included');
    expect(out.model_text).toContain(NOTE);
    expect(out.measurements.some((m) => m.metric_label.endsWith('starting Title not included'))).toBe(true);
  });

  it('the plan format and its sections', () =>
    check((who) => getPlanFormat(db({ golf_practice_plan_formats: { rows: [{ team_id: 'team-1', name: NAMED, sections: [{ key: 'a', name: PLAIN }, { key: 'b', name: 'After Maya’s 82' }] }] } }), who), notes(2)));

  it('class times: the terms, and a class two players are in counted once', () => {
    const block = (label: string) => ({ class_id: 'k', label, kind: 'class', source: 'pattern', starts_at: '2026-11-17T14:00:00Z', ends_at: '2026-11-17T15:00:00Z' });
    const player = (player_id: string) => ({ player_id, tracked: true, blocks: [block('Maya’s 82 seminar'), block(PLAIN)] });
    const payload = { on: '2026-11-17', team_time_zone: 'America/New_York', players: [ELI, NOAH].map(player), term: { id: 't1', label: NAMED, time_zone: 'America/New_York', classes_start: '2026-08-20', classes_end: '2026-12-01', exams_end: '2026-12-10' }, next_term: { id: 't2', label: 'Beat Maya’s 82', classes_start: '2027-01-10' } };
    return check((who) => getClassTimes({ rpc: async () => ({ data: payload, error: null }) } as never, who, { date: '2026-11-17' }), notes(3));
  });

  it('school terms', () => check((who) => getTeamSeasonSettings(db({ golf_team_terms: { rows: [NAMED, PLAIN].map((label) => ({ label, classes_start: day, ...mine })) } }), who)));
});

describe('a place that names a left-out player is not sent', () => {
  const HERS = 'Maya’s house';
  const CLUB = 'Pinehurst';
  /** The place that names her is dropped and counted, the other one is sent as typed; with nobody left out both are. */
  async function places(read: (who: CoachChatContext) => Promise<unknown>, note: string) {
    const out = (await read(coach)) as Read;
    const sent = JSON.stringify(out);
    expect(sent).not.toContain(HERS);
    expect(sent).toContain(CLUB);
    // Said to be there and not included: an empty one would read as a place nobody has set.
    expect(sent).toContain('Place not included');
    expect([out.coverage, out.coverage_note]).toEqual(['partial', expect.stringContaining(note)]);
    const whole = (await read(base)) as Read;
    expect(JSON.stringify(whole)).toContain(HERS);
    expect(whole.coverage_note ?? '').not.toContain('isn’t included');
  }
  const events: Tables = { golf_events: { rows: [HERS, CLUB].map((location, i) => ({ id: `e${i}`, title: PLAIN, location, event_type: 'other', start_time: soon, all_day: true, ...mine })) }, golf_event_attendance: { rows: [] } };

  it('where an event is', () => places((who) => getCalendar(db(events), who, { from: lately, to: new Date(Date.now() + 5 * 86_400_000).toISOString() }), NOTE));

  it('where a trip goes, leaves from and stays', () =>
    places((who) => getTeamTravel(db({ golf_travel_itineraries: { rows: [HERS, CLUB].map((place, i) => ({ id: `v${i}`, event_name: PLAIN, destination: place, departure_location: place, hotel_name: place, departure_date: day, notes: null, ...mine })) } }), who), notes(3)));

  it('where a player is away, on class days: one trip is one piece of writing', () => {
    const player = (player_id: string, destination: string) => ({ player_id, tracked: true, blocks: [], away: { destination, return_date: null, confirmed: true } });
    const payload = { on: '2026-11-17', team_time_zone: 'America/New_York', players: [player(ELI, HERS), player(NOAH, HERS), player(MAYA, CLUB)], term: null, next_term: null };
    return places((who) => getClassTimes({ rpc: async () => ({ data: payload, error: null }) } as never, who, { date: '2026-11-17' }), NOTE);
  });

  it('a location asked of a table', () => places((who) => ask(who, 'query_team_data', { table: 'golf_events', columns: ['title', 'location'], filters: [], limit: 10 }, events), NOTE));

  it('who hosts a tournament, asked of a table', () => {
    const hosted: Tables = { golf_tournaments: { rows: [HERS, CLUB].map((host, i) => ({ id: `t${i}`, name: PLAIN, host, start_date: day, ...mine })) } };
    return places((who) => ask(who, 'query_team_data', { table: 'golf_tournaments', columns: ['name', 'host'], filters: [], limit: 10 }, hosted), NOTE);
  });
});

describe('a title that names a left-out player, through Ask’s own tools', () => {
  const conversations: Tables = { golf_conversations: { rows: [NAMED, PLAIN].map((title, i) => ({ id: i ? THREAD : THREAD.replace(/1/g, '2'), title, updated_at: lately, golf_conversation_participants: [{ user_id: 'u1' }], 'golf_conversation_participants.user_id': 'u1', ...mine })) } };
  /** An `!inner` embed is filtered on the server; here the caller is on every thread. */
  const inThreads = (who: CoachChatContext, input: unknown) => {
    const ctx = ctxFor(who, conversations);
    const sb = ctx.sb as unknown as { from: (t: string) => Record<string, unknown> };
    const from = sb.from.bind(sb);
    sb.from = (table: string) => {
      const q = from(table);
      const eq = q.eq as (c: string, v: unknown) => unknown;
      q.eq = (c: string, v: unknown) => (c.includes('.') ? q : eq(c, v));
      return q;
    };
    return (toolsFor('ask', who).find((t) => t.name === 'get_messages') as ReadTool<unknown>).run(ctx, input);
  };

  it('the list of threads', () => check((who) => inThreads(who, { announcements: false })));

  it('one thread', async () => {
    const out = await inThreads(coach, { thread_id: THREAD.replace(/1/g, '2'), announcements: false });
    expect(JSON.stringify(out)).not.toMatch(/\b82\b/);
    expect(out.summary).toBe('0 recent messages in Title not included.');
    expect(out.coverage_note).toBe(NOTE);
  });

  it('announcements that ask to be acknowledged', () =>
    check((who) => ask(who, 'get_messages', { announcements: true }, { golf_announcements: { rows: [NAMED, PLAIN].map((title, i) => ({ id: `a${i}`, title, requires_acknowledgement: true, created_at: lately, ...mine })) } })));

  it('finding a thread by its title: the match comes back by its id', async () => {
    const out = await findThread.run(ctxFor(coach, conversations), { title: NAMED });
    expect(JSON.stringify(out)).not.toMatch(/\b82\b/);
    expect(out.summary).toBe(`One thread: Title not included. ${NOTE}`);
    expect(out.detail).toEqual({ matches: [{ id: THREAD.replace(/1/g, '2'), title: 'Title not included', members: 0 }] });
    expect((await findThread.run(ctxFor(base, conversations), { title: NAMED })).summary).toBe(`One thread: ${NAMED}.`);
  });

  const round = (notes: string | null, coachNote: string | null): RoundReviewLoad => ({
    kind: 'ok',
    review: { id: 'round-1', playerId: ELI, playerName: 'Eli Brandt', date: day, course: 'Pine Hill', type: 'practice', holesPlayed: 18, score: 74, toPar: 2, front: { score: 37, toPar: 1 }, back: { score: 37, toPar: 1 }, putts: 31, fairways: null, greens: null, strokesGained: null, recap: null, notes, coachNote, holes: [], holesError: false } as never,
  });
  it('a round’s notes, the player’s and the coach’s', async () => {
    const get = (who: CoachChatContext, load: RoundReviewLoad) => ask(who, 'get_round', { round_id: 'round-1' }, {}, { roundReview: async () => load });
    const out = await get(coach, round(NAMED, 'Beat Maya’s 82'));
    expect(JSON.stringify(out)).not.toMatch(/\b82\b/);
    expect(out.detail).toMatchObject({ player_note: null, coach_note: null });
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toBe(`This round was posted as a total, with no holes. ${notes(2)}`);
    expect(JSON.stringify(await get(coach, round(PLAIN, null)))).toContain(PLAIN);
    const whole = await get(base, round(NAMED, 'Beat Maya’s 82'));
    expect(whole.detail).toMatchObject({ player_note: NAMED, coach_note: 'Beat Maya’s 82' });
  });

  it('a draft plan’s card is the coach’s: its drills keep their own names there', async () => {
    const bank: Tables = { golf_team_drills: { rows: [NAMED, PLAIN].map((name, i) => ({ id: `d${i}`, name, area: 'putting', kind: 'random', minutes: 20, archived_at: null, ...mine })) }, golf_drills: { rows: [] } };
    server.client = db(bank);
    const block = { id: 'b', kind: 'team', title: 'Putting', len: 30, place: 'Green', drill: 'team:d0', note: '', aim: '', because: null, routine: true, sources: [], alternatives: [{ ref: 'team:d0', line: 'Or this' }] };
    const input = PracticeDraftInput.parse({ event_id: null, title: 'Plan', focus: '', place: '', minutes_asked: 30, groups: [], players: [], bring: [], blocks: [block] });
    const sent = await getDrillBank(db(bank), coach, {});
    expect(JSON.stringify(sent)).not.toMatch(/\b82\b/);
    const built = await practiceDraft(coach, input, new Map([['r1', sent]]));
    expect(built).toMatchObject({ ok: true, card: { drills: { 'team:d0': { name: NAMED, kind: 'random' }, 'team:d1': { name: PLAIN } }, alternatives: { b: [{ ref: 'team:d0', name: NAMED }] } } });
    // The model is told what it wrote, never the name.
    expect(built.message).not.toMatch(/\b82\b/);

    // A name that can't be read is left off the card, and the failure is recorded.
    vi.mocked(logServerError).mockClear();
    server.client = db({ golf_team_drills: { error: { message: 'timed out' } } });
    const unread = await practiceDraft(coach, input, new Map([['r1', sent]]));
    expect(unread).toMatchObject({ ok: true, card: { drills: { 'team:d1': { name: PLAIN } }, alternatives: {} } });
    expect(JSON.stringify(unread)).not.toContain('Title not included');
    expect(logServerError).toHaveBeenCalledWith('plan card drill names failed: timed out', expect.objectContaining({ handled: true, userId: 'u1' }));
  });

  const qualifier = (name: string) => ({ id: name === PLAIN ? 'q2' : 'q1', name, status: 'active', startDate: day, endDate: null, course: null, numRounds: 2, squad: 5, picks: 1, entrants: 3, submitted: 0, leaders: [] });
  it('the qualifiers', () => check((who) => ask(who, 'get_qualifiers', { limit: 5 }, {}, { qualifierList: async () => ({ items: [NAMED, PLAIN].map(qualifier), listError: false, standingsError: false }) as unknown as QualifierListScreen }), null));

  it('one qualifier’s board, and the coach’s reason for a pick', async () => {
    const reason = 'Steadier than Maya’s 82';
    const board = async () =>
      ({
        ...qualifier(NAMED),
        selectionState: 'draft',
        board: { rows: [{ playerId: ELI, name: 'Eli Brandt', position: 1, tied: false, played: 2, total: 146, toPar: 2, avg: 73, shortRounds: 0, state: null }], unscored: [], tieRule: 'share' },
        selections: [{ playerId: ELI, type: 'coach_pick', reasoning: reason }],
      }) as unknown as QualifierBoardScreen;
    const input = { qualifier_id: EVENT, limit: 5 };
    const sent = JSON.stringify(await ask(coach, 'get_qualifiers', input, {}, { qualifierBoard: board }));
    expect(sent).not.toMatch(/\b82\b/);
    expect(sent).toContain('Title not included');
    const whole = JSON.stringify(await ask(base, 'get_qualifiers', input, {}, { qualifierBoard: board }));
    expect(whole).toContain(reason);
    expect(whole).toContain(NAMED);
  });

  const tournament = (name: string) => ({ id: name === PLAIN ? 't2' : 't1', name, startDate: day, endDate: day, kind: 'tournament', format: 'stroke', cancelled: false, status: 'upcoming', lineup: { status: 'open', set: 0, of: 5 }, finish: null, rounds: [], playerRounds: [] });
  it('the tournaments', () =>
    check((who) => ask(who, 'get_tournaments', { limit: 5, notes: false }, {}, { tournaments: async () => ({ kind: 'ready', data: { players: [{ id: ELI, name: 'Eli Brandt' }], events: [NAMED, PLAIN].map(tournament), errors: {} } }) as unknown as TournamentsLoad }), null));

  it('a question put to a table: titles, names and labels', async () => {
    const events: Tables = { golf_events: { rows: [NAMED, PLAIN].map((title, i) => ({ id: `e${i}`, title, start_time: soon, ...mine })) } };
    await check((who) => ask(who, 'query_team_data', { table: 'golf_events', columns: ['title', 'start_time'], filters: [], limit: 10 }, events));
    const tournaments: Tables = { golf_tournaments: { rows: [NAMED, PLAIN].map((name, i) => ({ id: `n${i}`, name, start_date: day, ...mine })) } };
    await check((who) => ask(who, 'query_team_data', { table: 'golf_tournaments', columns: ['name', 'start_date'], filters: [], limit: 10 }, tournaments));
    // Cut at the limit as well: both are said.
    const cut = (await ask(coach, 'query_team_data', { table: 'golf_events', columns: ['title', 'start_time'], filters: [], limit: 1 }, events)) as Read;
    expect(cut.coverage).toBe('partial');
  });
});

describe('a practice plan’s own writing', () => {
  const blocks = [
    { id: 'b1', kind: 'team', title: 'Beat Maya’s 82', len: 20, coach: 'Coach Lin', note: 'Maya shot 82 here', place: 'Putting green', drill: { src: 'team', id: DRILL } },
    { id: 'b2', kind: 'team', title: PLAIN, len: 20, coach: null, note: 'Start short', place: 'Range', drill: null },
    { id: 'b3', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { [ELI]: 'Twenty wedges', [NOAH]: 'Fix what Maya’s 82 showed', [MAYA]: 'Shot 82, putt more' } },
    { id: 'b4', kind: 'stations', title: 'Stations', len: 20, coach: null, note: '', groupIds: ['ga'], turnMin: 20, moveMin: 0, turns: 1, grid: null, stations: [{ id: 's1', place: 'Bunker', coach: null, drill: null, note: 'Maya: 82 from here' }] },
  ];
  const body = (over: object = {}) => ({ v: 2, focus: 'After Maya’s 82', notes: 'Bring rain gear', place: 'Pine Hill', arrivalBufferMin: 0, bring: [{ item: 'Sticks', qty: 1 }], players: [ELI, MAYA, NOAH], groups: [{ id: 'ga', name: 'Group A', players: [ELI, MAYA], savedGroupId: null }], variants: { main: { blocks }, rain: { blocks: [{ id: 'r1', kind: 'team', title: 'Indoor, Maya’s 82', len: 60, coach: null, note: '', place: 'Gym', drill: null }] } }, ...over });
  const plan = (over: object = {}) => ({ id: PLAN, team_id: 'team-1', kind: 'event', for_player_id: null, due_on: null, event_id: EVENT, title: NAMED, step: 'build', body: body(), version: 3, status: 'draft', published_version: null, edited_after_publish: false, publish_at: null, coach_why: {}, active_variant: 'main', updated_at: '2026-11-10T12:00:00Z', ...over });
  const tables = (over: object = {}): Tables => ({
    golf_practice_plans: { rows: [plan(over)] },
    golf_events: { rows: [{ id: EVENT, team_id: 'team-1', title: NAMED, start_time: '2026-11-17T20:00:00Z', end_time: '2026-11-17T22:00:00Z', status: 'scheduled', cancelled_at: null, all_day: false }] },
    golf_team_drills: { rows: [{ id: DRILL, team_id: 'team-1', name: 'Maya’s 82 drill' }] },
  });
  const read = (who: CoachChatContext, over?: object) => getPlanContents(db(tables(over)), who, PLAN, {} as never) as Promise<Awaited<ReturnType<typeof getPlanContents>> & { model_text: string }>;

  it('its title, blocks, focus, notes, drills and what each player is to do', async () => {
    const out = await read(coach);
    const sent = JSON.stringify(out);
    expect(sent).not.toMatch(/\b82\b/);
    expect(out.summary).toBe('Title not included: 4 blocks, 80 minutes, a draft.');
    // What names nobody left out is still there, and so are who is in a group and the day itself.
    for (const kept of [PLAIN, 'Start short', 'Bring rain gear', 'Twenty wedges', 'Coach Lin', 'Group A: Eli Brandt, Maya Ortiz']) expect(out.model_text).toContain(kept);
    expect(out.coverage).toBe('partial');
    // Title, focus, a block’s title and note, a drill, two lines of own work, a station’s note and the rain plan’s block.
    expect(out.coverage_note).toBe(notes(9));
  });

  it('is sent as typed when nobody is left out', async () => {
    const out = await read(base);
    for (const typed of [NAMED, 'Beat Maya’s 82', 'Maya shot 82 here', 'After Maya’s 82', 'Shot 82, putt more', 'Maya’s 82 drill']) expect(out.model_text + out.summary).toContain(typed);
    expect(out.coverage).toBe('complete');
  });

  it('a make-up plan for a left-out player is about them whether or not it names them', async () => {
    const own = body({ focus: 'Lag putting after the 82', variants: { main: { blocks: [{ id: 'm1', kind: 'own', title: 'Putting', len: 30, coach: null, note: 'Three putts cost you', place: 'Green', lines: {} }] }, rain: null } });
    const over = { kind: 'makeup', for_player_id: MAYA, event_id: null, due_on: day, title: 'Make-up', body: own };
    const sent = JSON.stringify(await read(coach, over));
    expect(sent).not.toMatch(/\b82\b/);
    expect(sent).not.toContain('Three putts');
    // Its titles are about them too, named or not.
    expect(sent).not.toMatch(/Make-up"|"Putting"/);
    expect(sent).toContain('Title not included');
    expect(JSON.stringify(await read({ ...base, ai_left_out: [{ id: NOAH, name: 'Noah Kim' }] }, over))).toContain('Three putts');
  });

  it('GolfHelm’s own drill names stay, and a line for someone no longer on the team is not counted', async () => {
    const LIB = '00000000-0000-4000-8000-0000000000d2';
    const GONE = '00000000-0000-4000-8000-000000000009';
    const own = body({
      focus: '',
      variants: {
        main: {
          blocks: [
            { id: 'b1', kind: 'team', title: PLAIN, len: 20, coach: null, note: '', place: 'Range', drill: { src: 'lib', id: LIB } },
            { id: 'b2', kind: 'own', title: 'Own work', len: 20, coach: null, note: '', place: 'Range', lines: { [ELI]: 'Twenty wedges', [GONE]: 'Beat Maya’s 82' } },
          ],
        },
        rain: null,
      },
    });
    const library = { ...tables({ title: 'Tuesday', body: own }), golf_drills: { rows: [{ id: LIB, title: 'Maya ladder' }] } };
    const out = (await getPlanContents(db(library), coach, PLAN, {} as never)) as Awaited<ReturnType<typeof read>>;
    expect(out.model_text).toContain('Maya ladder');
    expect(out.coverage_note).toBeNull();
  });

  it('a practice with no plan yet', async () => {
    const out = await getPlanContents(db({ ...tables(), golf_practice_plans: { rows: [] } }), coach, EVENT, {} as never);
    expect(out.summary).toBe('Title not included has no plan saved yet.');
    expect(out.coverage).toBe('empty');
  });
});
