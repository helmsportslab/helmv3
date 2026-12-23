/**
 * Unit suite for recurring-event server actions (2026-06-10 calendar audit).
 *
 * Covers the two P0 fixes plus the P2 expressiveness layer:
 *   - P0 #1 root-delete cascade wipe → root promotion (children repointed,
 *     rule transferred, no orphans, promote-before-delete ordering)
 *   - P0 #2 series-edit date collapse → per-row deltas; title-only edits
 *     never touch date columns
 *   - P2: multi-weekday create, series extension via a new rule, caps
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeSupabase, type FakeSupabase } from '@/test/fixtures/fake-supabase';

// ---------------------------------------------------------------------------
// Mocks — the fake client is swapped per test via `fake`
// ---------------------------------------------------------------------------

let fake: FakeSupabase;

// The notify fan-outs run via next/server's after(), which throws outside a
// request scope — collect callbacks instead (same idiom as
// golf-events.test.ts) so the actions succeed and fan-outs stay testable.
let afterCallbacks: Array<() => Promise<void> | void> = [];

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => fake),
}));

vi.mock('next/server', () => ({
  after: vi.fn((cb: () => Promise<void> | void) => {
    afterCallbacks.push(cb);
  }),
}));

// Only the test that runs a series' invitation fan-out reaches these two.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(() => fake) }));
vi.mock('@/lib/calendar/rsvp', async (original) => ({ ...(await original<object>()), writeEventInvitationNotices: vi.fn(async () => ({ error: null })) }));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
  logServerException: vi.fn(async () => {}),
}));

vi.mock('@/lib/golf/resolve-team', () => ({
  resolveCoachTeamId: vi.fn(async () => 'team-1'),
}));

// The action now resolves the coach's team via the cookie-aware wrapper
// (program-head team switcher) — same stub, new import path.
vi.mock('@/lib/golf/resolve-team-server', () => ({
  resolveCoachTeamIdWithCookie: vi.fn(async () => 'team-1'),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import {
  createRecurringEvent,
  editRecurringEvent,
  deleteRecurringEvent,
} from '../recurring-events';
import { MAX_SERIES_OCCURRENCES } from '@/lib/golf/recurrence';
import { writeEventInvitationNotices } from '@/lib/calendar/rsvp';

type Row = Record<string, unknown>;
type RowFilter = (row: Row) => boolean;

// ---------------------------------------------------------------------------
// Fake-supabase augmentation: the production code uses PostgREST `.or()` on
// reads and `.or()/.gte()/.neq()` on writes, which the shared fixture does
// not implement. Patch the builder prototypes (runtime-visible despite the
// TS-private fields) so series filters behave like PostgREST.
// ---------------------------------------------------------------------------

function orFilter(expr: string): RowFilter {
  const clauses = expr.split(',').map((clause): RowFilter => {
    const firstDot = clause.indexOf('.');
    const secondDot = clause.indexOf('.', firstDot + 1);
    if (firstDot < 0 || secondDot < 0) throw new Error(`fake .or(): cannot parse "${clause}"`);
    const col = clause.slice(0, firstDot);
    const op = clause.slice(firstDot + 1, secondDot);
    const value = clause.slice(secondDot + 1);
    if (op === 'gte') return (row) => Date.parse(String(row[col])) >= Date.parse(value);
    if (op !== 'eq') throw new Error(`fake .or(): unsupported operator "${op}"`);
    return (row) => row[col] === value;
  });
  return (row) => clauses.some((clause) => clause(row));
}

interface PatchableQuery {
  state: { filters: RowFilter[] };
}
interface PatchableWrite {
  filters: RowFilter[];
}

function patchFakeBuilders(client: FakeSupabase): void {
  const queryProto = Object.getPrototypeOf(client.from('golf_events').select('*')) as Record<
    string,
    unknown
  >;
  queryProto.or = function (this: PatchableQuery, expr: string) {
    this.state.filters.push(orFilter(expr));
    return this;
  };

  const writeProto = Object.getPrototypeOf(client.from('golf_events').update({})) as Record<
    string,
    unknown
  >;
  writeProto.or = function (this: PatchableWrite, expr: string) {
    this.filters.push(orFilter(expr));
    return this;
  };
  writeProto.gte = function (this: PatchableWrite, col: string, value: unknown) {
    this.filters.push((row) => String(row[col] ?? '') >= String(value));
    return this;
  };
  writeProto.neq = function (this: PatchableWrite, col: string, value: unknown) {
    this.filters.push((row) => row[col] !== value);
    return this;
  };
}

// ---------------------------------------------------------------------------
// Seed data
//
// team-1: coach-1 (user u-coach) owns a 3-occurrence weekly series:
//   ev-root (Jun 1, holds the rule) ← ev-c2 (Jun 8) + ev-c3 (Jun 15).
// All times stored UTC; tests pass timezoneOffset: 0 so expectations are
// machine-timezone independent.
// ---------------------------------------------------------------------------

const RULE = 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3';

function eventRow(overrides: Row): Row {
  return {
    team_id: 'team-1',
    created_by: 'coach-1',
    title: 'Practice',
    event_type: 'practice',
    description: null,
    location: null,
    status: 'confirmed',
    requires_rsvp: false,
    rsvp_deadline: null,
    max_attendees: null,
    recurrence_rule: null,
    parent_event_id: null,
    ...overrides,
  };
}

function seriesTables(): Record<string, Row[]> {
  return {
    golf_coaches: [
      { id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' },
      { id: 'coach-2', user_id: 'u-other', organization_id: 'org-2' },
    ],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
    golf_events: [
      eventRow({
        id: 'ev-root',
        start_time: '2026-06-01T14:00:00+00:00',
        end_time: '2026-06-01T15:00:00+00:00',
        recurrence_rule: RULE,
      }),
      eventRow({
        id: 'ev-c2',
        start_time: '2026-06-08T14:00:00+00:00',
        end_time: '2026-06-08T15:00:00+00:00',
        parent_event_id: 'ev-root',
      }),
      eventRow({
        id: 'ev-c3',
        start_time: '2026-06-15T14:00:00+00:00',
        end_time: '2026-06-15T15:00:00+00:00',
        parent_event_id: 'ev-root',
      }),
    ],
  };
}

const INCIDENT_ROOT_ID = 'aeb46c1d-9777-43f0-8962-df4589f83354';
const INCIDENT_RULE = 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;COUNT=52';

/**
 * Same cardinality, rule, and UTC schedule as the series behind
 * JAVASCRIPT-NEXTJS-HQ. The captured edit expressed 09:00–11:00 at UTC−07,
 * which is exactly the stored 16:00–18:00 UTC window.
 */
function incidentSeriesTables(): Record<string, Row[]> {
  const firstStart = Date.parse('2026-07-27T16:00:00+00:00');
  const weekMs = 7 * 24 * 60 * 60 * 1_000;

  return {
    golf_coaches: [
      { id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' },
    ],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
    golf_events: Array.from({ length: 52 }, (_, index) => {
      const start = new Date(firstStart + index * weekMs);
      const end = new Date(start.getTime() + 2 * 60 * 60 * 1_000);
      return eventRow({
        id: index === 0 ? INCIDENT_ROOT_ID : `incident-child-${String(index).padStart(2, '0')}`,
        title: 'Momentic Recurring 302807',
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        recurrence_rule: index === 0 ? INCIDENT_RULE : null,
        parent_event_id: index === 0 ? null : INCIDENT_ROOT_ID,
      });
    }),
  };
}

let tables: Record<string, Row[]>;

function seed(userId: string, seedTables: Record<string, Row[]> = seriesTables()): void {
  tables = seedTables;
  fake = createFakeSupabase({ user: { id: userId }, tables });
  patchFakeBuilders(fake);
}

function events(): Row[] {
  return tables.golf_events ?? [];
}

function eventById(id: string): Row | undefined {
  return events().find((row) => row.id === id);
}

/** Every surviving parent_event_id must point at a surviving row. */
function expectNoOrphans(): void {
  const ids = new Set(events().map((row) => row.id));
  for (const row of events()) {
    if (row.parent_event_id !== null) {
      expect(ids.has(row.parent_event_id)).toBe(true);
    }
  }
}

/** Record every golf_events UPDATE payload (for "dates untouched" asserts). */
function spyOnUpdatePayloads(): Row[] {
  const payloads: Row[] = [];
  const origFrom = fake.from.bind(fake);
  fake.from = ((table: string) => {
    const api = origFrom(table);
    if (table !== 'golf_events') return api;
    return {
      ...api,
      update(payload: Row) {
        payloads.push(payload);
        return api.update(payload);
      },
    };
  }) as typeof fake.from;
  return payloads;
}

type SeriesWriteMethod = 'eq' | 'or' | 'gte' | 'select';

interface SeriesWriteCall {
  method: SeriesWriteMethod;
  args: unknown[];
}

interface SeriesWriteTrace {
  payload: Row;
  calls: SeriesWriteCall[];
}

type TraceableWriteBuilder = {
  [Method in SeriesWriteMethod]: (...args: unknown[]) => TraceableWriteBuilder;
};

/**
 * Capture the fluent PostgREST write contract without replacing its behavior.
 * This makes the regression assert the actual PATCH payload/filter order rather
 * than merely observing the final in-memory rows.
 */
function spyOnSeriesWriteContract(): SeriesWriteTrace[] {
  const traces: SeriesWriteTrace[] = [];
  const origFrom = fake.from.bind(fake);

  fake.from = ((table: string) => {
    const api = origFrom(table);
    if (table !== 'golf_events') return api;

    return {
      ...api,
      update(payload: Row) {
        const builder = api.update(payload) as unknown as TraceableWriteBuilder;
        const trace: SeriesWriteTrace = { payload, calls: [] };
        traces.push(trace);

        for (const method of ['eq', 'or', 'gte', 'select'] as const) {
          const original = builder[method].bind(builder);
          builder[method] = (...args: unknown[]) => {
            trace.calls.push({ method, args });
            original(...args);
            return builder;
          };
        }

        return builder;
      },
    };
  }) as typeof fake.from;

  return traces;
}

interface FailingResult {
  data: null;
  error: { message: string };
}
interface FailingBuilder extends PromiseLike<FailingResult> {
  eq: (...args: unknown[]) => FailingBuilder;
  neq: (...args: unknown[]) => FailingBuilder;
  in: (...args: unknown[]) => FailingBuilder;
  gte: (...args: unknown[]) => FailingBuilder;
  or: (...args: unknown[]) => FailingBuilder;
  select: (...args: unknown[]) => FailingBuilder;
  single: () => Promise<FailingResult>;
  maybeSingle: () => Promise<FailingResult>;
}

function makeFailingBuilder(message: string): FailingBuilder {
  const result: FailingResult = { data: null, error: { message } };
  const builder: FailingBuilder = {
    eq: () => builder,
    neq: () => builder,
    in: () => builder,
    gte: () => builder,
    or: () => builder,
    select: () => builder,
    single: async () => result,
    maybeSingle: async () => result,
    then: (onfulfilled, onrejected) => Promise.resolve(result).then(onfulfilled, onrejected),
  };
  return builder;
}

/** Make every golf_events UPDATE fail — simulates a crash during promotion. */
function failUpdates(): void {
  const origFrom = fake.from.bind(fake);
  fake.from = ((table: string) => {
    const api = origFrom(table);
    if (table !== 'golf_events') return api;
    return {
      ...api,
      update: () => makeFailingBuilder('update boom'),
    };
  }) as typeof fake.from;
}

/** Make the Nth golf_events INSERT fail — exercises create rollback. */
function failNthInsert(n: number): void {
  let count = 0;
  const origFrom = fake.from.bind(fake);
  fake.from = ((table: string) => {
    const api = origFrom(table);
    if (table !== 'golf_events') return api;
    return {
      ...api,
      insert(payload: unknown) {
        count += 1;
        if (count === n) return makeFailingBuilder('insert boom');
        return api.insert(payload);
      },
    };
  }) as typeof fake.from;
}

beforeEach(() => {
  vi.clearAllMocks();
  // The seeded series are June 2026 and later: today is before them, so every date is still to come unless a test says so.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-05-20T12:00:00Z'));
  afterCallbacks = [];
  seed('u-coach');
});

afterEach(() => {
  vi.useRealTimers();
});

// ===========================================================================
// deleteRecurringEvent — root promotion (P0 #1)
// ===========================================================================

describe('deleteRecurringEvent — root promotion', () => {
  it("scope 'this' on the ROOT promotes the earliest child instead of cascade-wiping (2-arg form)", async () => {
    const result = await deleteRecurringEvent('ev-root', 'this');

    expect(result.success).toBe(true);
    expect(eventById('ev-root')).toBeUndefined();

    // Earliest child became the new root and inherited the rule.
    const newRoot = eventById('ev-c2');
    expect(newRoot?.recurrence_rule).toBe(RULE);
    expect(newRoot?.parent_event_id).toBeNull();

    // Remaining sibling repointed at the new root.
    expect(eventById('ev-c3')?.parent_event_id).toBe('ev-c2');
    expect(events()).toHaveLength(2);
    expectNoOrphans();
  });

  it('3-arg legacy call form behaves identically', async () => {
    const result = await deleteRecurringEvent('ev-root', '2026-06-01', 'this');

    expect(result.success).toBe(true);
    expect(eventById('ev-root')).toBeUndefined();
    expect(eventById('ev-c2')?.recurrence_rule).toBe(RULE);
    expect(eventById('ev-c2')?.parent_event_id).toBeNull();
    expect(eventById('ev-c3')?.parent_event_id).toBe('ev-c2');
    expectNoOrphans();
  });

  it("scope 'this' on a CHILD plain-deletes without touching the series", async () => {
    const result = await deleteRecurringEvent('ev-c2', 'this');

    expect(result.success).toBe(true);
    expect(eventById('ev-c2')).toBeUndefined();
    expect(eventById('ev-root')?.recurrence_rule).toBe(RULE);
    expect(eventById('ev-c3')?.parent_event_id).toBe('ev-root');
    expect(events()).toHaveLength(2);
  });

  it("scope 'this' on a childless root plain-deletes", async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [
        eventRow({
          id: 'ev-solo',
          start_time: '2026-06-01T14:00:00+00:00',
          end_time: null,
          recurrence_rule: RULE,
        }),
      ],
    });

    const result = await deleteRecurringEvent('ev-solo', 'this');
    expect(result.success).toBe(true);
    expect(events()).toHaveLength(0);
  });

  it('aborts BEFORE deleting when promotion fails — series never left headless', async () => {
    failUpdates();
    const result = await deleteRecurringEvent('ev-root', 'this');

    expect(result.success).toBe(false);
    // Nothing was deleted, nothing was repointed: promote-first ordering.
    expect(events()).toHaveLength(3);
    expect(eventById('ev-root')?.recurrence_rule).toBe(RULE);
    expect(eventById('ev-c2')?.parent_event_id).toBe('ev-root');
    expect(eventById('ev-c3')?.parent_event_id).toBe('ev-root');
  });

  it("'thisAndFuture' from a child deletes forward and keeps the root", async () => {
    const result = await deleteRecurringEvent('ev-c2', '2026-06-08', 'thisAndFuture');

    expect(result.success).toBe(true);
    expect(events().map((row) => row.id)).toEqual(['ev-root']);
    expect(eventById('ev-root')?.recurrence_rule).toBe(RULE);
  });

  it("'thisAndFuture' 2-arg form derives the cutoff from the target's own start", async () => {
    const result = await deleteRecurringEvent('ev-c2', 'thisAndFuture');

    expect(result.success).toBe(true);
    expect(events().map((row) => row.id)).toEqual(['ev-root']);
  });

  it("'thisAndFuture' that catches a rescheduled-late ROOT promotes an earlier child first", async () => {
    // Root was moved to Jun 20 by a single-occurrence edit; children sit earlier.
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [
        eventRow({
          id: 'ev-root',
          start_time: '2026-06-20T14:00:00+00:00',
          end_time: '2026-06-20T15:00:00+00:00',
          recurrence_rule: RULE,
        }),
        eventRow({
          id: 'ev-c1',
          start_time: '2026-06-01T14:00:00+00:00',
          end_time: '2026-06-01T15:00:00+00:00',
          parent_event_id: 'ev-root',
        }),
        eventRow({
          id: 'ev-c2',
          start_time: '2026-06-08T14:00:00+00:00',
          end_time: '2026-06-08T15:00:00+00:00',
          parent_event_id: 'ev-root',
        }),
      ],
    });

    const result = await deleteRecurringEvent('ev-root', '2026-06-10', 'thisAndFuture');

    expect(result.success).toBe(true);
    expect(eventById('ev-root')).toBeUndefined();
    expect(eventById('ev-c1')?.recurrence_rule).toBe(RULE);
    expect(eventById('ev-c1')?.parent_event_id).toBeNull();
    expect(eventById('ev-c2')?.parent_event_id).toBe('ev-c1');
    expectNoOrphans();
  });

  it("'thisAndFuture' spanning the whole series deletes everything", async () => {
    const result = await deleteRecurringEvent('ev-root', '2026-01-01', 'thisAndFuture');

    expect(result.success).toBe(true);
    expect(events()).toHaveLength(0);
  });

  it("scope 'all' deletes the entire series from any member", async () => {
    const result = await deleteRecurringEvent('ev-c2', 'all');

    expect(result.success).toBe(true);
    expect(events()).toHaveLength(0);
  });

  it('rejects a 2-arg call whose second argument is not a scope', async () => {
    const result = await deleteRecurringEvent('ev-root', '2026-06-01');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid delete scope');
    expect(events()).toHaveLength(3);
  });

  it('requires authentication', async () => {
    fake = createFakeSupabase({ user: null, tables });
    const result = await deleteRecurringEvent('ev-root', 'this');
    expect(result).toEqual({ success: false, error: 'Not authenticated' });
  });

  it('rejects a coach who does not own the event', async () => {
    seed('u-other');
    const result = await deleteRecurringEvent('ev-root', 'this');
    expect(result).toEqual({ success: false, error: 'Not authorized' });
    expect(events()).toHaveLength(3);
  });

  // PRAC-C11: cancelling a whole series deletes its past dates, and players' drill scores went with them.
  it.each([['all', 'ev-c2'], ['this', 'ev-root']] as const)("scope '%s' keeps a practice that holds players' scores, and changes nothing", async (scope, id) => {
    tables.golf_practice_plans = [{ id: 'plan-1', event_id: 'ev-root' }];
    tables.golf_practice_drill_results = [{ id: 's1', plan_id: 'plan-1' }, { id: 's2', plan_id: 'plan-1' }];
    const before = events().map((row) => ({ ...row }));
    const result = await deleteRecurringEvent(id, scope);
    expect(result.success).toBe(false);
    expect(result.error).toContain('2 drill scores');
    expect(events()).toEqual(before);
  });

  it("'thisAndFuture' after the scored date still deletes", async () => {
    tables.golf_practice_plans = [{ id: 'plan-1', event_id: 'ev-root' }];
    tables.golf_practice_drill_results = [{ id: 's1', plan_id: 'plan-1' }];
    expect((await deleteRecurringEvent('ev-c2', '2026-06-08', 'thisAndFuture')).success).toBe(true);
    expect(eventById('ev-root')).toBeDefined();
  });

  it('returns an error for an unknown event', async () => {
    const result = await deleteRecurringEvent('nope', 'this');
    expect(result).toEqual({ success: false, error: 'Event not found' });
  });
});

// ===========================================================================
// editRecurringEvent — per-row deltas (P0 #2)
// ===========================================================================

describe('editRecurringEvent — per-row date deltas', () => {
  it("scope 'all' +2h shifts every occurrence by the delta, preserving each row's date", async () => {
    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      updates: {
        title: 'Practice',
        startDate: '2026-06-01',
        startTime: '16:00',
        endDate: '2026-06-01',
        endTime: '17:00',
      },
    });

    expect(result.success).toBe(true);
    const expected: Array<[string, string, string]> = [
      ['ev-root', '2026-06-01T16:00:00Z', '2026-06-01T17:00:00Z'],
      ['ev-c2', '2026-06-08T16:00:00Z', '2026-06-08T17:00:00Z'],
      ['ev-c3', '2026-06-15T16:00:00Z', '2026-06-15T17:00:00Z'],
    ];
    for (const [id, start, end] of expected) {
      const row = eventById(id);
      expect(Date.parse(String(row?.start_time))).toBe(Date.parse(start));
      expect(Date.parse(String(row?.end_time))).toBe(Date.parse(end));
    }
  });

  it('title-only edit never touches date columns', async () => {
    const payloads = spyOnUpdatePayloads();
    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      updates: {
        title: 'Renamed Practice',
        // Callers always re-send the (unchanged) schedule.
        startDate: '2026-06-01',
        startTime: '14:00',
        endDate: '2026-06-01',
        endTime: '15:00',
      },
    });

    expect(result.success).toBe(true);
    expect(payloads.length).toBeGreaterThan(0);
    for (const payload of payloads) {
      expect(payload).not.toHaveProperty('start_time');
      expect(payload).not.toHaveProperty('end_time');
    }
    // No date collapse: every occurrence keeps its own stored timestamp.
    expect(eventById('ev-root')?.start_time).toBe('2026-06-01T14:00:00+00:00');
    expect(eventById('ev-c2')?.start_time).toBe('2026-06-08T14:00:00+00:00');
    expect(eventById('ev-c3')?.start_time).toBe('2026-06-15T14:00:00+00:00');
    for (const id of ['ev-root', 'ev-c2', 'ev-c3']) {
      expect(eventById(id)?.title).toBe('Renamed Practice');
    }
  });

  it("an emptied location or notes clears it (stored null, not '')", async () => {
    const payloads = spyOnUpdatePayloads();
    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      updates: { title: 'Practice', location: '', description: '' },
    });

    expect(result.success).toBe(true);
    expect(payloads.length).toBeGreaterThan(0);
    for (const payload of payloads) {
      expect(payload).toMatchObject({ location: null, description: null });
    }
  });

  it("scope 'thisAndFuture' shifts only the target occurrence and later ones", async () => {
    const result = await editRecurringEvent({
      eventId: 'ev-c2',
      originalStartDate: '2026-06-08',
      scope: 'thisAndFuture',
      timezoneOffset: 0,
      updates: { startDate: '2026-06-08', startTime: '16:00' },
    });

    expect(result.success).toBe(true);
    expect(eventById('ev-root')?.start_time).toBe('2026-06-01T14:00:00+00:00');
    expect(Date.parse(String(eventById('ev-c2')?.start_time))).toBe(
      Date.parse('2026-06-08T16:00:00Z'),
    );
    expect(Date.parse(String(eventById('ev-c3')?.start_time))).toBe(
      Date.parse('2026-06-15T16:00:00Z'),
    );
    // Ends shift by the same delta when only the start moved.
    expect(Date.parse(String(eventById('ev-c3')?.end_time))).toBe(
      Date.parse('2026-06-15T17:00:00Z'),
    );
  });

  it("scope 'this' updates only the single occurrence", async () => {
    const result = await editRecurringEvent({
      eventId: 'ev-c2',
      originalStartDate: '2026-06-08',
      scope: 'this',
      timezoneOffset: 0,
      updates: { startDate: '2026-06-08', startTime: '16:00' },
    });

    expect(result.success).toBe(true);
    expect(Date.parse(String(eventById('ev-c2')?.start_time))).toBe(
      Date.parse('2026-06-08T16:00:00Z'),
    );
    expect(eventById('ev-root')?.start_time).toBe('2026-06-01T14:00:00+00:00');
    expect(eventById('ev-c3')?.start_time).toBe('2026-06-15T14:00:00+00:00');
  });

  it('rejects a coach who does not own the event', async () => {
    seed('u-other');
    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      updates: { title: 'Hijacked' },
    });
    expect(result).toEqual({ success: false, error: 'Not authorized' });
    expect(eventById('ev-root')?.title).toBe('Practice');
  });

  // -------------------------------------------------------------------------
  // `golf_events_end_after_start` CHECK (end_time IS NULL OR start_time IS NULL
  // OR end_time >= start_time). Moving a 14:00–15:00 occurrence to 16:00 while
  // leaving end_time at 15:00 is rejected outright with SQLSTATE 23514. This is
  // an independently reproduced single-occurrence defect, not an attribution
  // for a batched-series incident. The fake client below does not enforce check
  // constraints, so only these payload assertions can catch it.
  //
  // 'thisAndFuture' and 'all' already carried the end with the start; 'this'
  // did not, so the same drag succeeded or failed depending on which scope the
  // coach picked.
  // -------------------------------------------------------------------------
  describe('end_time never lands before start_time', () => {
    const invariant = (row: Row | undefined) => {
      const start = Date.parse(String(row?.start_time));
      const end = Date.parse(String(row?.end_time));
      expect(Number.isFinite(start)).toBe(true);
      expect(Number.isFinite(end)).toBe(true);
      expect(end).toBeGreaterThanOrEqual(start);
    };

    it("scope 'this' carries the end forward when only the start time moves", async () => {
      const result = await editRecurringEvent({
        eventId: 'ev-c2',
        originalStartDate: '2026-06-08',
        scope: 'this',
        timezoneOffset: 0,
        updates: { startDate: '2026-06-08', startTime: '16:00' },
      });

      expect(result.success).toBe(true);
      const row = eventById('ev-c2');
      invariant(row);
      // The occurrence keeps its one-hour duration: 16:00 → 17:00.
      expect(Date.parse(String(row?.end_time))).toBe(Date.parse('2026-06-08T17:00:00Z'));
      // Siblings are untouched.
      expect(eventById('ev-c3')?.start_time).toBe('2026-06-15T14:00:00+00:00');
      expect(eventById('ev-c3')?.end_time).toBe('2026-06-15T15:00:00+00:00');
    });

    it("scope 'this' still honours an explicit end time over the carried one", async () => {
      const result = await editRecurringEvent({
        eventId: 'ev-c2',
        originalStartDate: '2026-06-08',
        scope: 'this',
        timezoneOffset: 0,
        updates: { startDate: '2026-06-08', startTime: '16:00', endTime: '18:30' },
      });

      expect(result.success).toBe(true);
      const row = eventById('ev-c2');
      invariant(row);
      expect(Date.parse(String(row?.end_time))).toBe(Date.parse('2026-06-08T18:30:00Z'));
    });

    it("scope 'this' does not touch end_time when the start does not move", async () => {
      const payloads = spyOnUpdatePayloads();
      const result = await editRecurringEvent({
        eventId: 'ev-c2',
        originalStartDate: '2026-06-08',
        scope: 'this',
        timezoneOffset: 0,
        updates: { title: 'Short game' },
      });

      expect(result.success).toBe(true);
      expect(payloads.every((p) => !('end_time' in p))).toBe(true);
      expect(eventById('ev-c2')?.end_time).toBe('2026-06-08T15:00:00+00:00');
    });

    it('holds for every scope on the same forward drag', async () => {
      for (const scope of ['this', 'thisAndFuture', 'all'] as const) {
        seed('u-coach');
        const result = await editRecurringEvent({
          eventId: 'ev-c2',
          originalStartDate: '2026-06-08',
          scope,
          timezoneOffset: 0,
          updates: { startDate: '2026-06-08', startTime: '16:00' },
        });
        expect(result.success, scope).toBe(true);
        invariant(eventById('ev-c2'));
      }
    });

    // The other half of the invariant: an end EARLIER than the start. The
    // calendar editor renders the two times as independent inputs with no
    // relative validation, so this reaches the action intact. Postgres answers
    // 23514 (verified against production in a rolled-back transaction), which
    // used to reach the coach as "Failed to update ... Please try again." —
    // advice that can never work. The action must answer it itself, and must
    // not write anything.
    const backwardsWindow = { startDate: '2026-06-08', startTime: '16:00', endTime: '14:00' };

    it.each(['this', 'thisAndFuture', 'all'] as const)(
      "scope '%s' refuses an end time before the start time and writes nothing",
      async (scope) => {
        seed('u-coach');
        const payloads = spyOnUpdatePayloads();
        const result = await editRecurringEvent({
          eventId: 'ev-c2',
          originalStartDate: '2026-06-08',
          scope,
          timezoneOffset: 0,
          updates: backwardsWindow,
        });

        expect(result).toEqual({
          success: false,
          error: 'End time must be after the start time. Adjust the event end as well.',
        });
        expect(payloads).toEqual([]);
        for (const id of ['ev-root', 'ev-c2', 'ev-c3']) invariant(eventById(id));
        expect(eventById('ev-c2')?.start_time).toBe('2026-06-08T14:00:00+00:00');
        expect(eventById('ev-c2')?.end_time).toBe('2026-06-08T15:00:00+00:00');
      },
    );

    it('refuses a backwards window measured against the STORED start when the start does not move', async () => {
      // Only the end moves: 14:00–15:00 asked to end at 13:00. `startChanged`
      // is false here, so the comparison has to fall back to the stored start.
      const payloads = spyOnUpdatePayloads();
      const result = await editRecurringEvent({
        eventId: 'ev-c2',
        originalStartDate: '2026-06-08',
        scope: 'this',
        timezoneOffset: 0,
        updates: { endTime: '13:00' },
      });

      expect(result.success).toBe(false);
      expect(payloads).toEqual([]);
      invariant(eventById('ev-c2'));
    });

    it('still accepts an end exactly equal to the start (the CHECK allows it)', async () => {
      const result = await editRecurringEvent({
        eventId: 'ev-c2',
        originalStartDate: '2026-06-08',
        scope: 'this',
        timezoneOffset: 0,
        updates: { startDate: '2026-06-08', startTime: '16:00', endTime: '16:00' },
      });

      expect(result.success).toBe(true);
      invariant(eventById('ev-c2'));
    });
  });
});

// ===========================================================================
// JAVASCRIPT-NEXTJS-HQ — exact batched-series request contract
// ===========================================================================

describe('editRecurringEvent — 52-row PostgREST series contract', () => {
  /**
   * This hermetic contract exercises the shipped action with the exact captured
   * payload and a 52-row incident-shaped series. It proves timestamp
   * normalization and the PATCH filter/payload contract in every CI run.
   *
   * It deliberately does not claim to reproduce the unidentified live 400:
   * the repository's unit client cannot model PostgREST transport, RLS, or
   * PostgreSQL failures. Release verification must still replay this edit
   * against local/preview Supabase and inspect `describeWriteFailure` telemetry
   * before JAVASCRIPT-NEXTJS-HQ is resolved.
   */
  it.each([
    {
      scope: 'thisAndFuture' as const,
      expectedCalls: [
        { method: 'eq', args: ['team_id', 'team-1'] },
        {
          method: 'or',
          args: [`parent_event_id.eq.${INCIDENT_ROOT_ID},id.eq.${INCIDENT_ROOT_ID}`],
        },
        { method: 'gte', args: ['start_time', '2026-07-27T16:00:00+00:00'] },
        { method: 'select', args: ['id, start_time'] },
      ],
    },
    {
      scope: 'all' as const,
      expectedCalls: [
        { method: 'eq', args: ['team_id', 'team-1'] },
        {
          method: 'or',
          args: [`parent_event_id.eq.${INCIDENT_ROOT_ID},id.eq.${INCIDENT_ROOT_ID}`],
        },
        // Only the dates still to come (calendar-03): the clock in this suite is 2026-05-20T12:00Z.
        { method: 'gte', args: ['start_time', '2026-05-20T12:00:00.000Z'] },
        { method: 'select', args: ['id, start_time'] },
      ],
    },
  ])(
    "scope '$scope' emits the exact non-date PATCH and keeps all 52 windows valid",
    async ({ scope, expectedCalls }) => {
      seed('u-coach', incidentSeriesTables());
      const traces = spyOnSeriesWriteContract();

      const result = await editRecurringEvent({
        eventId: INCIDENT_ROOT_ID,
        originalStartDate: '2026-07-27T16:00:00+00:00',
        scope,
        timezoneOffset: 420,
        updates: {
          title: 'Momentic Recurring 302807',
          description: undefined,
          startDate: '2026-07-27',
          endDate: '2026-07-27',
          startTime: '09:00',
          endTime: '11:00',
          location: undefined,
          recurrenceRule: INCIDENT_RULE,
        },
      });

      expect(result.success).toBe(true);

      const seriesPatch = traces.find((trace) => trace.payload.title !== undefined);
      expect(seriesPatch).toEqual({
        payload: { title: 'Momentic Recurring 302807' },
        calls: expectedCalls,
      });

      expect(events()).toHaveLength(52);
      for (const [index, row] of events().entries()) {
        const expectedStart = Date.parse('2026-07-27T16:00:00Z') + index * 7 * 24 * 60 * 60 * 1_000;
        expect(Date.parse(String(row.start_time))).toBe(expectedStart);
        expect(Date.parse(String(row.end_time))).toBe(expectedStart + 2 * 60 * 60 * 1_000);
        expect(Date.parse(String(row.end_time))).toBeGreaterThanOrEqual(
          Date.parse(String(row.start_time)),
        );
      }
    },
  );
});

// ===========================================================================
// editRecurringEvent — series rule update + extension (P2 d)
// ===========================================================================

describe('editRecurringEvent — series extension', () => {
  it("scope 'all' with a longer rule appends the missing occurrences and stores the canonical rule", async () => {
    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      updates: { recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=5' },
    });

    expect(result.success).toBe(true);
    expect(events()).toHaveLength(5);
    expect(eventById('ev-root')?.recurrence_rule).toBe('RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=5');

    const appended = events()
      .filter((row) => !['ev-root', 'ev-c2', 'ev-c3'].includes(String(row.id)))
      .sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
    expect(appended).toHaveLength(2);
    expect(Date.parse(String(appended[0]?.start_time))).toBe(Date.parse('2026-06-22T14:00:00Z'));
    expect(Date.parse(String(appended[1]?.start_time))).toBe(Date.parse('2026-06-29T14:00:00Z'));
    for (const row of appended) {
      expect(row.parent_event_id).toBe('ev-root');
      expect(row.recurrence_rule).toBeNull();
      expect(row.title).toBe('Practice');
    }
    // Existing occurrences untouched.
    expect(eventById('ev-c2')?.start_time).toBe('2026-06-08T14:00:00+00:00');
    expect(eventById('ev-c3')?.start_time).toBe('2026-06-15T14:00:00+00:00');
  });

  it('extension respects the MAX_SERIES_OCCURRENCES cap', async () => {
    // 2-row daily series → capacity is MAX−2, and a runaway daily rule has
    // more than enough future dates to hit it exactly.
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [
        eventRow({
          id: 'ev-root',
          start_time: '2026-06-01T14:00:00+00:00',
          end_time: '2026-06-01T15:00:00+00:00',
          recurrence_rule: 'RRULE:FREQ=DAILY;INTERVAL=1;COUNT=2',
        }),
        eventRow({
          id: 'ev-c2',
          start_time: '2026-06-02T14:00:00+00:00',
          end_time: '2026-06-02T15:00:00+00:00',
          parent_event_id: 'ev-root',
        }),
      ],
    });

    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      updates: { recurrenceRule: 'RRULE:FREQ=DAILY;INTERVAL=1;COUNT=9999' },
    });

    expect(result.success).toBe(true);
    expect(events()).toHaveLength(MAX_SERIES_OCCURRENCES);
  });

  it('rejects an unparseable rule', async () => {
    const result = await editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      updates: { recurrenceRule: 'garbage' },
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid recurrence rule');
    expect(events()).toHaveLength(3);
  });
});

// ===========================================================================
// createRecurringEvent — transactional generation
// ===========================================================================

describe('createRecurringEvent', () => {
  // CAL-C45: a single event with nobody picked is open to the team and tells no one (Q-108); a series rang the roster.
  it.each([
    ['nobody picked: tells no one', undefined, 0],
    ['one player picked: tells that player', ['player-1'], 1],
  ])('a new series that asks for replies, %s', async (_name, attendeeIds, told) => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
      golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_team_members: ['player-1', 'player-2'].map((id) => ({ team_id: 'team-1', player_id: id, status: 'active' })),
      golf_players: [{ id: 'player-1', user_id: 'u-p1' }, { id: 'player-2', user_id: 'u-p2' }],
      golf_events: [],
    });
    const result = await createRecurringEvent({
      title: 'Practice',
      eventType: 'practice',
      startDate: '2026-06-01',
      startTime: '09:00',
      endTime: '11:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=2',
      requiresRsvp: true,
      attendeeIds,
      timezoneOffset: 0,
    });
    expect(result.success).toBe(true);
    for (const run of afterCallbacks) await run();
    expect(writeEventInvitationNotices).toHaveBeenCalledTimes(told);
    if (told) expect(writeEventInvitationNotices).toHaveBeenCalledWith(expect.objectContaining({ userIds: ['u-p1'] }));
  });

  it('CAL-05 a weekly 3 PM series across the 1 Nov clock change stays at 3 PM local with the zone given', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });
    // Chicago: CDT (UTC-5) until 1 Nov 2026, then CST (UTC-6). The client's single offset is the root's (300).
    const result = await createRecurringEvent({
      title: 'Practice',
      eventType: 'practice',
      startDate: '2026-10-22',
      startTime: '15:00',
      endTime: '17:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3',
      timezoneOffset: 300,
      timeZone: 'America/Chicago',
    });
    expect(result.success).toBe(true);
    const starts = events()
      .map((row) => new Date(String(row.start_time)).toISOString())
      .sort();
    expect(starts).toEqual(['2026-10-22T20:00:00.000Z', '2026-10-29T20:00:00.000Z', '2026-11-05T21:00:00.000Z']);
    const ends = events()
      .map((row) => new Date(String(row.end_time)).toISOString())
      .sort();
    expect(ends[2]).toBe('2026-11-05T23:00:00.000Z');
  });

  it('stores the series RSVP deadline with the zone offset on the deadline date, the same instant on every row', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });
    // The editor sends datetime-local wall time. 6 PM on 2 Nov is CST (UTC-6), though the series starts in CDT (300).
    const result = await createRecurringEvent({
      title: 'Practice',
      eventType: 'practice',
      startDate: '2026-10-29',
      startTime: '15:00',
      endTime: '17:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=2',
      requiresRsvp: true,
      rsvpDeadline: '2026-11-02T18:00',
      timezoneOffset: 300,
      timeZone: 'America/Chicago',
    });
    expect(result.success).toBe(true);
    expect(events()).toHaveLength(2);
    for (const row of events()) {
      expect(row.rsvp_deadline).toBe('2026-11-02T18:00-06:00');
      expect(new Date(String(row.rsvp_deadline)).toISOString()).toBe('2026-11-03T00:00:00.000Z');
    }
  });

  it('falls back to the single offset for the RSVP deadline when no zone is given', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });
    const result = await createRecurringEvent({
      title: 'Practice',
      eventType: 'practice',
      startDate: '2026-06-01',
      startTime: '09:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=2',
      requiresRsvp: true,
      rsvpDeadline: '2026-06-01T06:00',
      timezoneOffset: 240,
    });
    expect(result.success).toBe(true);
    for (const row of events()) expect(row.rsvp_deadline).toBe('2026-06-01T06:00-04:00');
  });

  it('creates a root + children series with parent links', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });

    const result = await createRecurringEvent({
      title: 'Lifting',
      eventType: 'training',
      startDate: '2026-06-01',
      startTime: '09:00',
      endTime: '10:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3',
      timezoneOffset: 0,
    });

    expect(result.success).toBe(true);
    expect(events()).toHaveLength(3);

    const roots = events().filter((row) => row.recurrence_rule !== null);
    expect(roots).toHaveLength(1);
    const root = roots[0]!;
    expect(root.parent_event_id).toBeNull();
    expect(root.id).toBe(result.data?.eventId);
    expect(Date.parse(String(root.start_time))).toBe(Date.parse('2026-06-01T09:00:00Z'));

    const children = events().filter((row) => row.recurrence_rule === null);
    expect(children).toHaveLength(2);
    const childStarts = children.map((row) => Date.parse(String(row.start_time))).sort((a, b) => a - b);
    expect(childStarts).toEqual([
      Date.parse('2026-06-08T09:00:00Z'),
      Date.parse('2026-06-15T09:00:00Z'),
    ]);
    for (const child of children) {
      expect(child.parent_event_id).toBe(root.id);
    }
  });

  it('expands a Mon/Wed/Fri multi-weekday rule across a month boundary', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });

    const result = await createRecurringEvent({
      title: 'Short game',
      eventType: 'practice',
      startDate: '2026-06-29', // Monday
      startTime: '09:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;COUNT=6',
      timezoneOffset: 0,
    });

    expect(result.success).toBe(true);
    const starts = events()
      .map((row) => String(row.start_time).slice(0, 10))
      .sort();
    expect(starts).toEqual([
      '2026-06-29',
      '2026-07-01',
      '2026-07-03',
      '2026-07-06',
      '2026-07-08',
      '2026-07-10',
    ]);
  });

  it('rolls back the root when the child insert fails (no half-built series)', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });
    failNthInsert(2); // first insert = root, second = children

    const result = await createRecurringEvent({
      title: 'Lifting',
      eventType: 'training',
      startDate: '2026-06-01',
      startTime: '09:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3',
      timezoneOffset: 0,
    });

    expect(result.success).toBe(false);
    expect(events()).toHaveLength(0);
  });

  it('rejects an invalid recurrence rule', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });

    const result = await createRecurringEvent({
      title: 'Lifting',
      eventType: 'training',
      startDate: '2026-06-01',
      recurrenceRule: 'RRULE:NOPE',
      timezoneOffset: 0,
    });

    expect(result).toEqual({ success: false, error: 'Invalid recurrence rule' });
    expect(events()).toHaveLength(0);
  });

  it('rejects an end time before the start time instead of building an unstorable series', async () => {
    seed('u-coach', {
      golf_coaches: [{ id: 'coach-1', user_id: 'u-coach', organization_id: 'org-1' }],
    golf_team_coach_staff: [{ team_id: 'team-1', coach_id: 'coach-1' }],
      golf_events: [],
    });

    const result = await createRecurringEvent({
      title: 'Lifting',
      eventType: 'training',
      startDate: '2026-06-01',
      startTime: '09:00',
      endTime: '08:00',
      recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3',
      timezoneOffset: 0,
    });

    expect(result).toEqual({
      success: false,
      error: 'End time must be after the start time. Adjust the event end as well.',
    });
    expect(events()).toHaveLength(0);
  });
});

// ===========================================================================
// Calendar audit 2026-12-03
// ===========================================================================

/** Fail the golf_events UPDATE whose payload moves the row with this id, once. */
function failMoveOnce(id: string): void {
  let tripped = false;
  const origFrom = fake.from.bind(fake);
  fake.from = ((table: string) => {
    const api = origFrom(table);
    if (table !== 'golf_events') return api;
    return {
      ...api,
      update(payload: Record<string, unknown>) {
        const w = api.update(payload) as unknown as { eq: (c: string, v: unknown) => unknown };
        const eq = w.eq.bind(w);
        w.eq = (c: string, v: unknown) => (!tripped && c === 'id' && v === id && 'start_time' in payload ? ((tripped = true), makeFailingBuilder('write boom')) : eq(c, v));
        return w;
      },
    };
  }) as typeof fake.from;
}

describe('editRecurringEvent — a date edit that fails part-way can be retried (audit F5)', () => {
  const move = () =>
    editRecurringEvent({
      eventId: 'ev-root',
      originalStartDate: '2026-06-01',
      scope: 'all',
      timezoneOffset: 0,
      // A cross-day move: Monday 14:00 to Tuesday 16:00, so a second shift of a moved row would land a day late.
      updates: { title: 'Practice', startDate: '2026-06-02', startTime: '16:00', endDate: '2026-06-02', endTime: '17:00' },
    });

  it('puts the rows it wrote back when one write fails, so the series is whole and the retry finishes the move', async () => {
    failMoveOnce('ev-c3');
    const first = await move();
    expect(first.success).toBe(false);
    // Nothing is left half-moved.
    expect(Date.parse(String(eventById('ev-root')?.start_time))).toBe(Date.parse('2026-06-01T14:00:00Z'));
    expect(Date.parse(String(eventById('ev-c2')?.start_time))).toBe(Date.parse('2026-06-08T14:00:00Z'));
    expect(Date.parse(String(eventById('ev-c3')?.start_time))).toBe(Date.parse('2026-06-15T14:00:00Z'));

    const retry = await move();
    expect(retry.success).toBe(true);
    for (const [id, start] of [
      ['ev-root', '2026-06-02T16:00:00Z'],
      ['ev-c2', '2026-06-09T16:00:00Z'],
      ['ev-c3', '2026-06-16T16:00:00Z'],
    ] as const) {
      expect(Date.parse(String(eventById(id)?.start_time))).toBe(Date.parse(start));
    }
  });

  it('when a written row can’t be put back, says to reload instead of inviting a retry that would move it twice', async () => {
    let writes = 0;
    const origFrom = fake.from.bind(fake);
    fake.from = ((table: string) => {
      const api = origFrom(table);
      if (table !== 'golf_events') return api;
      return {
        ...api,
        update(payload: Record<string, unknown>) {
          const w = api.update(payload) as unknown as { eq: (c: string, v: unknown) => unknown };
          const eq = w.eq.bind(w);
          // The first row's move lands; every write after it (the next move, then the put-back) fails.
          w.eq = (c: string, v: unknown) => (c === 'id' && (writes += 1) > 1 ? makeFailingBuilder('write boom') : eq(c, v));
          return w;
        },
      };
    }) as typeof fake.from;
    const result = await move();
    expect(result).toEqual({ success: false, error: expect.stringMatching(/Reload the calendar/) });
  });

  it('writes the edited occurrence last, so a failure never leaves the anchor moved ahead of its series', async () => {
    const order: string[] = [];
    const origFrom = fake.from.bind(fake);
    fake.from = ((table: string) => {
      const api = origFrom(table);
      if (table !== 'golf_events') return api;
      return {
        ...api,
        update(payload: Record<string, unknown>) {
          const w = api.update(payload) as unknown as { eq: (c: string, v: unknown) => unknown };
          const eq = w.eq.bind(w);
          w.eq = (c: string, v: unknown) => {
            if (c === 'id' && 'start_time' in payload) order.push(String(v));
            return eq(c, v);
          };
          return w;
        },
      };
    }) as typeof fake.from;
    expect((await move()).success).toBe(true);
    expect(order[order.length - 1]).toBe('ev-root');
  });
});

describe('editRecurringEvent — who hears about a series edit (audit F11)', () => {
  const edit = (updates: Record<string, unknown>) =>
    editRecurringEvent({ eventId: 'ev-root', originalStartDate: '2026-06-01', scope: 'all', timezoneOffset: 0, updates: { title: 'Practice', ...updates } });

  it('a notes-only edit tells no one, as a single event’s does not', async () => {
    expect((await edit({ description: 'Bring wedges' })).success).toBe(true);
    expect(afterCallbacks).toHaveLength(0);
  });

  it('a reply-setting-only edit tells no one', async () => {
    expect((await edit({ requiresRsvp: true })).success).toBe(true);
    expect(afterCallbacks).toHaveLength(0);
  });

  it('a new place still tells the players', async () => {
    expect((await edit({ location: 'Back nine' })).success).toBe(true);
    expect(afterCallbacks.length).toBeGreaterThan(0);
  });
});

// ===========================================================================
// CAL-C12: a series edit changes the type and the players of its coming dates
// ===========================================================================
describe('editRecurringEvent — type and players for the coming dates (CAL-C12)', () => {
  const day = (id: string, date: string, extra: Row = {}) =>
    eventRow({ id, start_time: `${date}T14:00:00+00:00`, end_time: `${date}T15:00:00+00:00`, parent_event_id: 'p1', ...extra });
  // As the coach's invitation writes it (`notified_at`); a player's own reply to an event open to the team has none.
  const mark = (id: string, eventId: string, playerId: string, status: string, notified_at: string | null = '2026-05-20T12:00:00+00:00') => ({ id, event_id: eventId, player_id: playerId, status, notified_at });
  const member = (playerId: string, extra: Row = {}) => ({ team_id: 'team-1', player_id: playerId, status: 'active', ...extra });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-10T12:00:00Z'));
    afterCallbacks = [];
    seed('u-coach', {
      ...seriesTables(),
      golf_team_members: [member('pl-1'), member('pl-2'), member('pl-3'), member('pl-left', { status: 'inactive' }), member('pl-other', { team_id: 'team-2' })],
      golf_events: [
        day('p1', '2026-06-01', { parent_event_id: null, recurrence_rule: RULE }),
        day('n1', '2026-06-15'),
        day('n2', '2026-06-22'),
      ],
      golf_event_attendance: [
        mark('m1', 'p1', 'pl-1', 'attended'),
        mark('m2', 'n1', 'pl-1', 'accepted'),
        mark('m3', 'n2', 'pl-1', 'pending'),
        mark('m4', 'n2', 'pl-2', 'declined'),
      ],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const edit = (updates: Record<string, unknown>, scope: 'this' | 'thisAndFuture' | 'all' = 'all') =>
    editRecurringEvent({ eventId: 'n1', originalStartDate: '2026-06-15T14:00:00+00:00', scope, timezoneOffset: 0, updates });
  const who = () =>
    (tables.golf_event_attendance ?? []).map((r) => `${String(r.event_id)} ${String(r.player_id)} ${String(r.status)}`).sort();

  it('a new type goes on the coming dates, not the played one, and tells the players', async () => {
    expect((await edit({ eventType: 'meeting' })).success).toBe(true);
    expect(events().map((r) => r.event_type)).toEqual(['practice', 'meeting', 'meeting']);
    expect(afterCallbacks.length).toBeGreaterThan(0);
  });

  it('refuses a type a coach can’t give a series', async () => {
    expect((await edit({ eventType: 'class' })).success).toBe(false);
    expect(events().map((r) => r.event_type)).toEqual(['practice', 'practice', 'practice']);
  });

  it('adds a player to every coming date and keeps the replies already in', async () => {
    expect(await edit({ addAttendeeIds: ['pl-2', 'pl-3'] })).toEqual({ success: true });
    expect(who()).toEqual([
      'n1 pl-1 accepted',
      'n1 pl-2 pending',
      'n1 pl-3 pending',
      'n2 pl-1 pending',
      'n2 pl-2 declined',
      'n2 pl-3 pending',
      'p1 pl-1 attended',
    ]);
  });

  it('takes a player off the coming dates and keeps the played date’s mark', async () => {
    expect((await edit({ removeAttendeeIds: ['pl-1'] })).success).toBe(true);
    expect(who()).toEqual(['n2 pl-2 declined', 'p1 pl-1 attended']);
  });

  it('Save and tell sends a player taken off one notice for the whole series, and a plain save none (CAL-C44)', async () => {
    tables.golf_players = ['pl-1', 'pl-2', 'pl-left'].map((id) => ({ id, user_id: `u-${id}` }));
    tables.golf_calendar_notifications = [];
    expect(await edit({ removeAttendeeIds: ['pl-2'] })).toEqual({ success: true });
    expect(tables.golf_calendar_notifications).toEqual([]);
    expect(await edit({ removeAttendeeIds: ['pl-1'], tellRemoved: true })).toEqual({ success: true });
    expect(tables.golf_calendar_notifications).toHaveLength(1);
    expect(tables.golf_calendar_notifications[0]).toMatchObject({ user_id: 'u-pl-1', event_id: 'n1', message: expect.stringMatching(/^Mon, Jun 15 at .* and 1 later$/) });
  });

  it('adds players along with a move', async () => {
    expect((await edit({ startDate: '2026-06-15', startTime: '16:00', addAttendeeIds: ['pl-3'] })).success).toBe(true);
    expect(who()).toEqual(expect.arrayContaining(['n1 pl-3 pending', 'n2 pl-3 pending']));
    expect(who()).not.toContain('p1 pl-3 pending');
  });

  describe('from a date already played, "This and following"', () => {
    const fromPlayed = (updates: Record<string, unknown>) =>
      editRecurringEvent({ eventId: 'p1', originalStartDate: '2026-06-01T14:00:00+00:00', scope: 'thisAndFuture', timezoneOffset: 0, updates });

    it('taking a player off keeps their attendance on the played date', async () => {
      expect(await fromPlayed({ removeAttendeeIds: ['pl-1'] })).toEqual({ success: true });
      expect(who()).toEqual(['n2 pl-2 declined', 'p1 pl-1 attended']);
    });

    it('adding a player leaves them off the played date', async () => {
      expect(await fromPlayed({ addAttendeeIds: ['pl-3'] })).toEqual({ success: true });
      expect(who().filter((r) => r.includes('pl-3'))).toEqual(['n1 pl-3 pending', 'n2 pl-3 pending']);
    });

    it('does so along with a new place or a new time, which the played date still takes', async () => {
      expect((await fromPlayed({ location: 'Back nine', removeAttendeeIds: ['pl-1'], addAttendeeIds: ['pl-3'] })).success).toBe(true);
      expect(who()).toEqual(['n1 pl-3 pending', 'n2 pl-2 declined', 'n2 pl-3 pending', 'p1 pl-1 attended']);
      expect((await fromPlayed({ startDate: '2026-06-01', startTime: '16:00', removeAttendeeIds: ['pl-2'] })).success).toBe(true);
      expect(who()).toEqual(['n1 pl-3 pending', 'n2 pl-3 pending', 'p1 pl-1 attended']);
      expect(eventById('p1')?.location).toBe('Back nine');
    });

    it('moving the played date to a day still to come doesn’t make its attendance fair game', async () => {
      expect((await fromPlayed({ startDate: '2026-06-12', startTime: '14:00', removeAttendeeIds: ['pl-1'] })).success).toBe(true);
      expect(who()).toContain('p1 pl-1 attended');
    });

    it('with no date still to come, says the players stay as they are', async () => {
      vi.setSystemTime(new Date('2026-08-01T00:00:00Z'));
      const before = who();
      const only = await fromPlayed({ removeAttendeeIds: ['pl-1'] });
      expect(only.success).toBe(false);
      expect(only.error).toBe('These dates have already started, so their players stay as they are. Pick This event to change one date by itself.');
      const res = (await fromPlayed({ location: 'Back nine', removeAttendeeIds: ['pl-1'] })) as { success: boolean; data?: { invitationsError?: string } };
      expect(res.success).toBe(true);
      expect(res.data?.invitationsError).toBe('The changes were saved, but the players stay as they are: every date here has already started.');
      expect(eventById('p1')?.location).toBe('Back nine');
      expect(who()).toEqual(before);
    });

    it('the invitation opens the first date they were added to, not the played one', async () => {
      for (const row of events()) row.requires_rsvp = true;
      await fromPlayed({ addAttendeeIds: ['pl-3'] });
      const { writeEventInvitationNotices } = await import('@/lib/calendar/rsvp');
      for (const run of afterCallbacks) await run();
      expect(vi.mocked(writeEventInvitationNotices).mock.lastCall?.[0]).toMatchObject({ eventId: 'n1', message: 'Reply for each date.' });
    });
  });

  describe('a date open to the whole team (no invite list)', () => {
    // n2 invites no one; pl-2 replied to it by themselves.
    beforeEach(() => {
      tables.golf_event_attendance = [mark('m1', 'p1', 'pl-1', 'attended'), mark('m2', 'n1', 'pl-1', 'accepted'), mark('m4', 'n2', 'pl-2', 'declined', null)];
    });

    it('stays open when a player is added across the series', async () => {
      expect(await edit({ addAttendeeIds: ['pl-3'] })).toEqual({ success: true });
      expect(who().filter((r) => r.includes('pl-3'))).toEqual(['n1 pl-3 pending']);
    });

    it('takes the list when the coach starts one from an open date', async () => {
      tables.golf_event_attendance = [mark('m1', 'p1', 'pl-1', 'attended')];
      expect((await edit({ addAttendeeIds: ['pl-1', 'pl-3'] })).success).toBe(true);
      expect(who()).toEqual(['n1 pl-1 pending', 'n1 pl-3 pending', 'n2 pl-1 pending', 'n2 pl-3 pending', 'p1 pl-1 attended']);
    });

    describe('opened from a played date', () => {
      const fromPlayed = (updates: Record<string, unknown>) =>
        editRecurringEvent({ eventId: 'p1', originalStartDate: '2026-06-01T14:00:00+00:00', scope: 'thisAndFuture', timezoneOffset: 0, updates }) as Promise<{ success: boolean; error?: string; data?: { invitationsError?: string } }>;
      const pl3 = () => who().filter((r) => r.includes('pl-3'));

      it('stays open when the played date was open too, and the listed date still takes the player', async () => {
        tables.golf_event_attendance = [mark('m1', 'p1', 'pl-1', 'attended', null), mark('m2', 'n1', 'pl-1', 'accepted')];
        expect(await fromPlayed({ addAttendeeIds: ['pl-3'] })).toEqual({ success: true });
        expect(pl3()).toEqual(['n1 pl-3 pending']);
      });

      it('says no one was added when every date to come is open, and only claims a save when there was one', async () => {
        tables.golf_event_attendance = [mark('m1', 'p1', 'pl-1', 'attended')];
        expect(await fromPlayed({ addAttendeeIds: ['pl-3'] })).toEqual({ success: false, error: 'No one was added: the dates to come are already open to the whole team.' });
        const saved = await fromPlayed({ location: 'Back nine', addAttendeeIds: ['pl-3'] });
        expect(saved.success).toBe(true);
        expect(saved.data?.invitationsError).toBe('The changes were saved, but no one was added: the dates to come are already open to the whole team.');
        expect(eventById('n1')?.location).toBe('Back nine');
        expect(pl3()).toEqual([]);
      });

      it('says it differently for a meeting, which only its players see', async () => {
        for (const row of events()) row.event_type = 'meeting';
        tables.golf_event_attendance = [mark('m1', 'p1', 'pl-1', 'attended')];
        expect(await fromPlayed({ addAttendeeIds: ['pl-3'] })).toEqual({ success: false, error: 'No one was added: the meetings to come have no players yet. Open the next one and add them there.' });
        expect(pl3()).toEqual([]);
      });
    });

    it('invites no one, and says so, when the lists can’t be read', async () => {
      const origFrom = fake.from.bind(fake);
      fake.from = ((table: string) => {
        const api = origFrom(table);
        if (table !== 'golf_event_attendance') return api;
        const failed: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ data: null, error: { message: 'timeout' } }) };
        for (const k of ['in', 'eq', 'order', 'range']) failed[k] = () => failed;
        return { ...api, select: () => failed };
      }) as typeof fake.from;
      const res = (await edit({ addAttendeeIds: ['pl-3'] })) as { success: boolean; data?: { invitationsError?: string } };
      expect(res.data?.invitationsError).toMatch(/invitations didn't/);
      expect(who()).toHaveLength(3);
    });
  });

  it('one date alone takes its own players', async () => {
    expect((await edit({ addAttendeeIds: ['pl-3'] }, 'this')).success).toBe(true);
    expect(who().filter((r) => r.includes('pl-3'))).toEqual(['n1 pl-3 pending']);
  });

  it('never invites someone who left or is on another team', async () => {
    expect((await edit({ addAttendeeIds: ['pl-left', 'pl-other'] })).success).toBe(true);
    expect(who()).toHaveLength(4);
  });

  it('says so when the roster can’t be read, and invites no one', async () => {
    const origFrom = fake.from.bind(fake);
    fake.from = ((table: string) => {
      const api = origFrom(table);
      if (table !== 'golf_team_members') return api;
      const failed: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ data: null, error: { message: 'timeout' } }) };
      failed.eq = () => failed;
      return { ...api, select: () => failed };
    }) as typeof fake.from;
    const res = (await edit({ location: 'Back nine', addAttendeeIds: ['pl-3'] })) as { success: boolean; data?: { invitationsError?: string } };
    expect(res.success).toBe(true);
    expect(res.data?.invitationsError).toMatch(/invitations didn’t|invitations didn't/);
    expect(eventById('n2')?.location).toBe('Back nine');
    expect(who()).toHaveLength(4);
  });

  it('invites on the Bell only when the series asks for replies', async () => {
    await edit({ addAttendeeIds: ['pl-3'] });
    expect(afterCallbacks).toHaveLength(0);
    for (const row of events()) row.requires_rsvp = true;
    await edit({ addAttendeeIds: ['pl-2'] });
    expect(afterCallbacks).toHaveLength(1);
  });
});

// ===========================================================================
// calendar-03 (CAL-C05): the dates already played are the record. "All" is all upcoming.
// ===========================================================================
describe('a series edit or cancel leaves the dates that have started alone (calendar-03)', () => {
  const day = (id: string, date: string, extra: Row = {}) =>
    eventRow({ id, start_time: `${date}T14:00:00+00:00`, end_time: `${date}T15:00:00+00:00`, parent_event_id: 'p1', ...extra });
  const mark = (id: string, eventId: string) => ({ id, event_id: eventId, player_id: 'pl-1', status: 'attended', player: { user_id: 'u-player' } });

  beforeEach(() => {
    seed('u-coach', {
      ...seriesTables(),
      golf_events: [
        day('p1', '2026-06-01', { parent_event_id: null, recurrence_rule: RULE }),
        day('p2', '2026-06-08'),
        day('p3', '2026-06-15'),
        day('n1', '2026-06-22'),
        day('n2', '2026-06-29'),
        day('n3', '2026-07-06'),
      ],
      golf_event_attendance: [mark('m1', 'p1'), mark('m2', 'p2'), mark('m3', 'p3')],
    });
    // Mid practice on 15 June: that one has started too.
    vi.setSystemTime(new Date('2026-06-15T14:30:00Z'));
  });

  const ids = () => events().map((r) => r.id);

  it("cancelling 'all' from a coming date keeps the 3 played dates and their marks", async () => {
    expect(await deleteRecurringEvent('n1', 'all')).toEqual({ success: true });
    expect(ids()).toEqual(['p1', 'p2', 'p3']);
    expect(tables.golf_event_attendance).toHaveLength(3);
    expect(eventById('p1')?.recurrence_rule).toBe(RULE);
    expectNoOrphans();
  });

  it("cancelling 'all' from a played date, the first one included, keeps the played dates", async () => {
    expect((await deleteRecurringEvent('p1', 'all')).success).toBe(true);
    expect(ids()).toEqual(['p1', 'p2', 'p3']);
  });

  it("cancelling 'this and following' from a played date keeps the played dates", async () => {
    expect((await deleteRecurringEvent('p2', '2026-06-08T14:00:00+00:00', 'thisAndFuture')).success).toBe(true);
    expect(ids()).toEqual(['p1', 'p2', 'p3']);
  });

  it('says so when every date has started, and removes nothing', async () => {
    vi.setSystemTime(new Date('2026-08-01T00:00:00Z'));
    const res = await deleteRecurringEvent('n1', 'all');
    expect(res.success).toBe(false);
    expect(res.error).toBe('Every date in this series has already started, so there is nothing left to cancel.');
    expect(ids()).toHaveLength(6);
  });

  it('cancels a series made before dates were linked by its coming dates only', async () => {
    for (const row of events()) Object.assign(row, { parent_event_id: null, recurrence_rule: null });
    expect((await deleteRecurringEvent('n1', 'all')).success).toBe(true);
    expect(ids()).toEqual(['p1', 'p2', 'p3']);
  });

  it("a new place for 'all' goes on the coming dates only", async () => {
    const res = await editRecurringEvent({ eventId: 'n1', originalStartDate: '2026-06-22T14:00:00+00:00', scope: 'all', timezoneOffset: 0, updates: { location: 'Back nine' } });
    expect(res.success).toBe(true);
    expect(events().map((r) => r.location)).toEqual([null, null, null, 'Back nine', 'Back nine', 'Back nine']);
  });

  it("a new time for 'all' moves the coming dates only", async () => {
    const res = await editRecurringEvent({
      eventId: 'n1', originalStartDate: '2026-06-22T14:00:00+00:00', scope: 'all', timezoneOffset: 0,
      updates: { startDate: '2026-06-22', startTime: '16:00', endDate: '2026-06-22', endTime: '17:00' },
    });
    expect(res.success).toBe(true);
    expect(events().map((r) => new Date(String(r.start_time)).getUTCHours())).toEqual([14, 14, 14, 16, 16, 16]);
  });

  it("'this and following' from a played date changes that one and the coming ones, not the played ones between", async () => {
    const place = await editRecurringEvent({ eventId: 'p2', originalStartDate: '2026-06-08T14:00:00+00:00', scope: 'thisAndFuture', timezoneOffset: 0, updates: { location: 'Back nine' } });
    expect(place.success).toBe(true);
    expect(events().map((r) => r.location)).toEqual([null, 'Back nine', null, 'Back nine', 'Back nine', 'Back nine']);
    const time = await editRecurringEvent({
      eventId: 'p2', originalStartDate: '2026-06-08T14:00:00+00:00', scope: 'thisAndFuture', timezoneOffset: 0,
      updates: { startDate: '2026-06-08', startTime: '16:00', endDate: '2026-06-08', endTime: '17:00' },
    });
    expect(time.success).toBe(true);
    expect(events().map((r) => new Date(String(r.start_time)).getUTCHours())).toEqual([14, 16, 14, 16, 16, 16]);
  });

  it('a longer rule adds dates on the new schedule, not on the one the first practice was played at', async () => {
    const res = await editRecurringEvent({
      eventId: 'n1', originalStartDate: '2026-06-22T14:00:00+00:00', scope: 'all', timezoneOffset: 0,
      updates: { location: 'Back nine', startDate: '2026-06-22', startTime: '16:00', endDate: '2026-06-22', endTime: '17:00', recurrenceRule: 'RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=7' },
    });
    expect(res.success).toBe(true);
    const added = events()[6];
    expect(new Date(String(added?.start_time)).toISOString()).toBe('2026-07-13T16:00:00.000Z');
    expect(added?.location).toBe('Back nine');
  });
});

// A blocked word, written ROT13 as the word filter's own list and tests are.
const rot13 = (s: string) => s.replace(/[a-zA-Z]/g, (c) => {
  const base = c <= 'Z' ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
});
const BLOCKED = rot13('lbh ner n snttbg');

describe('a series checks its words like one event does (messages-06)', () => {
  beforeEach(() => {
    seed('u-coach', { ...seriesTables(), golf_events: [eventRow({ id: 'p1', parent_event_id: null, recurrence_rule: RULE })] });
  });

  it.each(['title', 'location', 'description'])('refuses a new series over its %s, and writes nothing', async (field) => {
    const r = await createRecurringEvent({ title: 'Practice', eventType: 'practice', startDate: '2026-06-01', recurrenceRule: RULE, [field]: BLOCKED });
    expect(r).toEqual({ success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE });
    expect(events()).toHaveLength(1);
  });

  it.each(['title', 'location', 'description'])('refuses a series edit over its %s', async (field) => {
    const before = JSON.stringify(events());
    const r = await editRecurringEvent({ eventId: 'p1', originalStartDate: '2026-06-01T14:00:00+00:00', scope: 'all', timezoneOffset: 0, updates: { [field]: BLOCKED } });
    expect(r).toEqual({ success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE });
    expect(JSON.stringify(events())).toBe(before);
  });
});
