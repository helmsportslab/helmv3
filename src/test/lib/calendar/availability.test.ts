/**
 * Regression tests for src/lib/calendar/availability.ts — calendar audit
 * 2026-06-10, finding #7 (conflict detection blind to timed team events) and
 * #24 (unwindowed lifetime accepted-RSVP fetch).
 *
 * The shared fake-supabase fixture has no `.or()` / embedded-filter support,
 * so these tests use a purpose-built stub that ACTUALLY APPLIES the generated
 * PostgREST filters (eq/neq/in/gte/lte/or, dotted paths for embedded rows,
 * range pagination). That makes the window-query regression meaningful: the
 * old date-collapsed filters exclude the seeded timed events under these same
 * semantics, the new timestamp-overlap filters include them.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  findCommonAvailability,
  getUserBusyPeriods,
  getUserBusyPeriodsWithStatus,
  periodsOverlap,
} from '@/lib/calendar/availability';
import { checkEventConflicts } from '@/lib/calendar/conflicts';

type Row = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Filter-applying stub
// ---------------------------------------------------------------------------

/**
 * The hour a coach actually reads off the calendar, in a named zone.
 *
 * Module scope on purpose: every assertion about a wall-clock time in this file
 * has to be made in the zone the time was WRITTEN in. `.getHours()` answers in
 * the runner's zone, which is how a 09:00 New York class came to assert as 9 on
 * a UTC-4 laptop and 13 in CI.
 */
function hourIn(instant: Date, timeZone: string): number {
  return Number(
    new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' })
      .format(instant),
  );
}

function get(row: Row, path: string): unknown {
  let cur: unknown = row;
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Row)[part];
  }
  return cur;
}

function compare(v: unknown, op: string, val: string): boolean {
  if (v === null || v === undefined) return false;
  const s = String(v);
  switch (op) {
    case 'eq': return s === val;
    case 'neq': return s !== val;
    case 'gt': return s > val;
    case 'gte': return s >= val;
    case 'lt': return s < val;
    case 'lte': return s <= val;
    default: return false;
  }
}

class StubQuery implements PromiseLike<{ data: Row[]; error: null }> {
  private filters: Array<(r: Row) => boolean> = [];
  private rangeFrom?: number;
  private rangeTo?: number;
  private orderCol?: string;

  constructor(
    private readonly rows: Row[],
    private readonly rangeLog?: Array<[number, number]>,
  ) {}

  select(): this { return this; }
  eq(col: string, v: unknown): this { this.filters.push((r) => get(r, col) === v); return this; }
  neq(col: string, v: unknown): this { this.filters.push((r) => get(r, col) !== v); return this; }
  in(col: string, vs: unknown[]): this { this.filters.push((r) => vs.includes(get(r, col))); return this; }
  gte(col: string, v: unknown): this { this.filters.push((r) => compare(get(r, col), 'gte', String(v))); return this; }
  lte(col: string, v: unknown): this { this.filters.push((r) => compare(get(r, col), 'lte', String(v))); return this; }
  is(col: string, v: null): this { this.filters.push((r) => (get(r, col) ?? null) === v); return this; }
  or(expr: string, opts?: { referencedTable?: string }): this {
    const prefix = opts?.referencedTable ? `${opts.referencedTable}.` : '';
    const arms = expr.split(',').map((s) => s.trim());
    this.filters.push((r) =>
      arms.some((arm) => {
        const m = arm.match(/^([\w.]+)\.(eq|neq|gt|gte|lt|lte)\.(.+)$/);
        if (!m) throw new Error(`stub .or(): unsupported arm "${arm}"`);
        return compare(get(r, prefix + m[1]!), m[2]!, m[3]!);
      }),
    );
    return this;
  }
  order(col: string): this { this.orderCol = col; return this; }
  range(from: number, to: number): this {
    this.rangeLog?.push([from, to]);
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }
  async maybeSingle(): Promise<{ data: Row | null; error: null }> {
    const rows = this.apply();
    return { data: rows[0] ?? null, error: null };
  }
  private apply(): Row[] {
    let result = this.rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.orderCol) {
      const col = this.orderCol;
      result = [...result].sort((a, b) => (String(get(a, col)) < String(get(b, col)) ? -1 : 1));
    }
    if (this.rangeFrom !== undefined && this.rangeTo !== undefined) {
      result = result.slice(this.rangeFrom, this.rangeTo + 1);
    }
    return result;
  }
  then<R1 = { data: Row[]; error: null }, R2 = never>(
    onfulfilled?: ((v: { data: Row[]; error: null }) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return Promise.resolve({ data: this.apply(), error: null }).then(
      onfulfilled ?? undefined,
      onrejected ?? undefined,
    );
  }
}

function createStubClient(
  tables: Record<string, Row[]>,
  rangeLogs: Record<string, Array<[number, number]>> = {},
): SupabaseClient {
  return {
    from(table: string) {
      return {
        select: () => new StubQuery(tables[table] ?? [], rangeLogs[table]),
      };
    },
  } as unknown as SupabaseClient;
}

// ---------------------------------------------------------------------------
// Seeds — player p1 (user u1) on team t1
// ---------------------------------------------------------------------------

/** Known-key seed shape so indexed access is non-optional under strict TS. */
interface SeedTables extends Record<string, Row[]> {
  golf_players: Row[];
  golf_coaches: Row[];
  golf_teams: Row[];
  golf_team_members: Row[];
  golf_events: Row[];
  golf_event_attendance: Row[];
  golf_player_classes: Row[];
  golf_coach_blocked_time: Row[];
  golf_team_settings: Row[];
}

function baseTables(): SeedTables {
  return {
    golf_players: [{ id: 'p1', user_id: 'u1', first_name: 'Nick', last_name: 'Rini', avatar_url: null }],
    golf_coaches: [],
    golf_teams: [],
    golf_team_members: [{ team_id: 't1', player_id: 'p1', status: 'active' }],
    golf_events: [],
    golf_event_attendance: [],
    golf_player_classes: [],
    golf_coach_blocked_time: [],
    // Seeded EMPTY on purpose: the default state is "this team has no settings
    // row", which is not an edge case — 5 of the 10 production teams are in it.
    golf_team_settings: [],
  };
}

describe('getUserBusyPeriods — timed team events (audit #7)', () => {
  it('returns a TIMED practice that overlaps the queried window', async () => {
    const tables = baseTables();
    // Existing timed practice 17:00–19:00Z. Under the old date-collapsed
    // filters (gte/lte 'YYYY-MM-DD') this row was invisible because
    // '2026-06-10T17:00:00Z' > '2026-06-10'.
    tables.golf_events.push({
      id: 'e1', team_id: 't1', title: 'Team Practice', status: 'scheduled',
      start_time: '2026-06-10T17:00:00+00:00', end_time: '2026-06-10T19:00:00+00:00',
      created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-06-10T18:00:00Z'),
      new Date('2026-06-10T20:00:00Z'),
      supabase,
    );

    expect(busy).toHaveLength(1);
    expect(busy[0]!.title).toBe('Team Practice');
    expect(busy[0]!.start.toISOString()).toBe('2026-06-10T17:00:00.000Z');
  });

  it('includes an event that starts inside the window with a null end_time', async () => {
    const tables = baseTables();
    tables.golf_events.push({
      id: 'e1', team_id: 't1', title: 'Tee Time', status: 'scheduled',
      start_time: '2026-06-10T18:30:00+00:00', end_time: null, created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    const busy = await getUserBusyPeriods(
      'u1', new Date('2026-06-10T18:00:00Z'), new Date('2026-06-10T20:00:00Z'), supabase,
    );

    expect(busy).toHaveLength(1);
  });

  it('excludes events fully outside the window and soft-cancelled events', async () => {
    const tables = baseTables();
    tables.golf_events.push(
      { id: 'before', team_id: 't1', title: 'Earlier', status: 'scheduled',
        start_time: '2026-06-10T10:00:00+00:00', end_time: '2026-06-10T11:00:00+00:00', created_by: 'c1' },
      { id: 'after', team_id: 't1', title: 'Later', status: 'scheduled',
        start_time: '2026-06-10T21:00:00+00:00', end_time: '2026-06-10T22:00:00+00:00', created_by: 'c1' },
      { id: 'cancelled', team_id: 't1', title: 'Cancelled Practice', status: 'cancelled',
        start_time: '2026-06-10T18:30:00+00:00', end_time: '2026-06-10T19:30:00+00:00', created_by: 'c1' },
    );
    const supabase = createStubClient(tables);

    const busy = await getUserBusyPeriods(
      'u1', new Date('2026-06-10T18:00:00Z'), new Date('2026-06-10T20:00:00Z'), supabase,
    );

    expect(busy).toHaveLength(0);
  });

  it('windows the accepted-RSVP fetch instead of pulling lifetime history (audit #24)', async () => {
    const tables = baseTables();
    // Player accepted an event on ANOTHER team (not in teamIds) so it flows
    // through the attendance arm; one in-window, one years earlier.
    tables.golf_event_attendance.push(
      {
        id: 'a1', player_id: 'p1', status: 'accepted', event_id: 'in-window',
        event: { id: 'in-window', title: 'Scrimmage', status: 'scheduled',
          start_time: '2026-06-10T18:30:00+00:00', end_time: '2026-06-10T19:30:00+00:00' },
      },
      {
        id: 'a2', player_id: 'p1', status: 'accepted', event_id: 'ancient',
        event: { id: 'ancient', title: 'Old Event', status: 'scheduled',
          start_time: '2023-01-05T18:30:00+00:00', end_time: '2023-01-05T19:30:00+00:00' },
      },
    );
    const supabase = createStubClient(tables);

    const busy = await getUserBusyPeriods(
      'u1', new Date('2026-06-10T18:00:00Z'), new Date('2026-06-10T20:00:00Z'), supabase,
    );

    expect(busy).toHaveLength(1);
    expect(busy[0]!.title).toBe('Scrimmage');
  });

  it("never relabels a TEAMMATE's class as a plain event through an accepted attendance row", async () => {
    // The attendance arm used to push every accepted row as type 'event' with
    // the row's real title and no event_type check. An attendance row on a
    // classmate's synced class (obtainable before respondToEvent refused
    // them) therefore reached conflict-inbox as an ordinary event, carrying
    // the class name straight past the class-detail access gate.
    const tables = baseTables();
    tables.golf_event_attendance.push({
      id: 'a1', player_id: 'p1', status: 'accepted', event_id: 'ev-theirs',
      event: {
        id: 'ev-theirs', title: 'ECON 350: Econometrics', status: 'scheduled',
        start_time: '2026-06-10T18:30:00+00:00', end_time: '2026-06-10T19:30:00+00:00',
        event_type: 'class', description: 'Instructor: Dr. Who\n[class:cls-p2]',
      },
    });

    const busy = await getUserBusyPeriods(
      'u1', new Date('2026-06-10T18:00:00Z'), new Date('2026-06-10T20:00:00Z'), createStubClient(tables),
    );

    expect(busy).toHaveLength(0);
  });

  it('paginates past the PostgREST 1000-row page cap', async () => {
    const tables = baseTables();
    // 1200 non-overlapping 30-minute events inside the window.
    const base = Date.parse('2026-06-01T00:00:00Z');
    for (let i = 0; i < 1200; i++) {
      const start = new Date(base + i * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 30 * 60 * 1000);
      tables.golf_events.push({
        id: `e${String(i).padStart(5, '0')}`, team_id: 't1', title: `Slot ${i}`,
        status: 'scheduled', start_time: start.toISOString(), end_time: end.toISOString(),
        created_by: 'c1',
      });
    }
    const rangeLog: Array<[number, number]> = [];
    const supabase = createStubClient(tables, { golf_events: rangeLog });

    const busy = await getUserBusyPeriods(
      'u1', new Date('2026-06-01T00:00:00Z'), new Date('2026-09-01T00:00:00Z'), supabase,
    );

    expect(busy).toHaveLength(1200);
    // Two pages were walked: [0,999] then [1000,1999].
    expect(rangeLog.length).toBeGreaterThanOrEqual(2);
    expect(rangeLog[0]).toEqual([0, 999]);
    expect(rangeLog[1]).toEqual([1000, 1999]);
  });
});

describe('getUserBusyPeriods — class occurrences belong to ONE player', () => {
  // syncClassToCalendar writes each class meeting as a plain golf_events row on
  // the TEAM calendar (that is what puts classes on the calendar's "All" lens),
  // tagged `[class:<id>]` in the description and with no per-member column. The
  // team-event sweep therefore counted every player's class schedule as every
  // OTHER member's busy time — a coach filtering the calendar to their own
  // avatar saw the whole roster's classes (coach report, 2026-08-05).
  function classEvent(id: string, classId: string, title: string): Row {
    return {
      id,
      team_id: 't1',
      title,
      status: 'scheduled',
      start_time: '2026-06-10T18:30:00+00:00',
      end_time: '2026-06-10T19:30:00+00:00',
      created_by: null,
      description: `Instructor: Dr. Who\nCredits: 3\n[class:${classId}]`,
    };
  }

  /** Coach c1 (user u2) over org org1, which owns team t1. */
  function coachTables(): SeedTables {
    const tables = baseTables();
    tables.golf_coaches.push({ id: 'c1', user_id: 'u2', organization_id: 'org1' });
    tables.golf_teams.push({ id: 't1', organization_id: 'org1' });
    return tables;
  }

  const WINDOW: [Date, Date] = [
    new Date('2026-06-10T18:00:00Z'),
    new Date('2026-06-10T20:00:00Z'),
  ];

  it('keeps a player\'s class off the COACH\'s own busy calendar', async () => {
    const tables = coachTables();
    tables.golf_player_classes.push({ id: 'cls-p1', player_id: 'p1', class_name: 'Marketing Management' });
    tables.golf_events.push(
      classEvent('ev-class', 'cls-p1', 'BUS 324: Marketing Management'),
      // Control: a REAL team event must still count as the coach's busy time.
      { id: 'ev-team', team_id: 't1', title: 'Team Practice', status: 'scheduled',
        start_time: '2026-06-10T18:00:00+00:00', end_time: '2026-06-10T19:00:00+00:00',
        created_by: 'c1', description: 'Bring wedges' },
    );

    const busy = await getUserBusyPeriods('u2', WINDOW[0], WINDOW[1], createStubClient(tables));

    expect(busy.map((p) => p.title)).toEqual(['Team Practice']);
  });

  it('keeps a TEAMMATE\'s class off a player\'s busy calendar but keeps their own', async () => {
    const tables = baseTables();
    tables.golf_players.push({ id: 'p2', user_id: 'u2', first_name: 'Other', last_name: 'Player' });
    tables.golf_team_members.push({ team_id: 't1', player_id: 'p2', status: 'active' });
    tables.golf_player_classes.push(
      { id: 'cls-p1', player_id: 'p1', class_name: 'Marketing Management' },
      { id: 'cls-p2', player_id: 'p2', class_name: 'Econometrics' },
    );
    tables.golf_events.push(
      classEvent('ev-mine', 'cls-p1', 'BUS 324: Marketing Management'),
      classEvent('ev-theirs', 'cls-p2', 'ECON 350: Econometrics'),
    );

    const busy = await getUserBusyPeriods('u1', WINDOW[0], WINDOW[1], createStubClient(tables));

    expect(busy).toHaveLength(1);
    expect(busy[0]!.title).toBe('BUS 324: Marketing Management');
    // It is a class, not a team event — the overlay labels/colors on `type`.
    expect(busy[0]!.type).toBe('class');
  });

  it('drops a class occurrence whose class row is gone (orphan blocks nobody)', async () => {
    const tables = baseTables();
    tables.golf_events.push(classEvent('ev-orphan', 'cls-deleted', 'PHYS 101: Mechanics'));

    const busy = await getUserBusyPeriods('u1', WINDOW[0], WINDOW[1], createStubClient(tables));

    expect(busy).toHaveLength(0);
  });
});

describe('getUserBusyPeriods — unsynced classes expand within their term only', () => {
  // A class that never made it onto the calendar has to come from
  // golf_player_classes. `days` holds the SHORT codes the class UI writes
  // ('M', 'T', 'W', 'Th'), which the old expansion compared against full
  // lowercase weekday names — so it silently produced nothing.
  const MONDAY = new Date(2026, 8, 14); // 2026-09-14, inside Fall 2026
  const TUESDAY = new Date(2026, 8, 15);
  const THURSDAY = new Date(2026, 8, 17);

  // ── Why two window helpers, and not one ──────────────────────────────────
  //
  // `expandRecurringClass` takes the calendar day from the RUNTIME's zone
  // (`current.getDay()`, `runtimeDateKey`) but resolves the class's wall clock
  // in the TEAM's ('America/New_York' here — golf_team_settings is seeded
  // EMPTY, so the code falls back to DEFAULT_TIMEZONE). The two only agree when
  // the runner happens to sit in the team's zone, which is why this block was
  // green on a UTC-4 laptop and red in CI: a 09:00 New York class is 13:00 UTC,
  // and under Pacific/Kiritimati it lands outside a local-midnight window
  // entirely. CI runs the suite under shifted zones to catch that, and did.
  //
  // On Vercel the runtime is UTC and every team is behind it, so the two agree
  // in production. That is why this is fixed here and not in the expansion —
  // but it makes the runner's zone a real input, so the windows have to stop
  // depending on it:
  //
  //   dayWindow  — exactly the local day. Zone-independent for a NEGATIVE
  //                assertion: a local Sunday is Sunday under every runner, so
  //                a Monday/Wednesday/Friday class is skipped everywhere.
  //   aroundDay  — the local day ±1. Guarantees a POSITIVE assertion finds its
  //                occurrence however far the runner's zone shifts it. Safe
  //                because it is only used where the neighbouring days are not
  //                meeting days: for an M/W/F class, Monday is flanked by
  //                Sunday and Tuesday, so exactly one meeting is still in range.
  const TEAM_TZ = 'America/New_York';

  function dayWindow(day: Date): [Date, Date] {
    const start = new Date(day); start.setHours(0, 0, 0, 0);
    const end = new Date(day); end.setHours(23, 59, 59, 999);
    return [start, end];
  }

  function aroundDay(day: Date): [Date, Date] {
    const start = new Date(day); start.setDate(start.getDate() - 1); start.setHours(0, 0, 0, 0);
    const end = new Date(day); end.setDate(end.getDate() + 1); end.setHours(23, 59, 59, 999);
    return [start, end];
  }


  function classRow(over: Row = {}): Row {
    return {
      id: 'cls-1', player_id: 'p1', class_name: 'MATH 2415 - Calculus III',
      days: ['M', 'W', 'F'], start_time: '09:00', end_time: '10:15',
      semester: 'Fall 2026', ...over,
    };
  }

  it('expands a short-code meeting day the old full-name match missed', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push(classRow());
    const [start, end] = aroundDay(MONDAY);

    const busy = await getUserBusyPeriods('u1', start, end, createStubClient(tables));

    expect(busy).toHaveLength(1);
    expect(busy[0]!.type).toBe('class');
    expect(busy[0]!.title).toBe('MATH 2415 - Calculus III');
    // 09:00 in the TEAM's zone. This read `.getHours()`, which returns 9 only
    // on a machine that happens to be UTC-4.
    expect(hourIn(busy[0]!.start, TEAM_TZ)).toBe(9);
    // The control, so the line above cannot pass vacuously: 14 Sep 2026 is EDT
    // (UTC-4), so 09:00 New York is exactly 13:00Z. The bug this file guards —
    // `setHours` resolving in the runtime zone — put the block at 09:00Z, which
    // still reads "9" to a naive check but is 05:00 to the coach.
    expect(busy[0]!.start.toISOString()).toBe('2026-09-14T13:00:00.000Z');
  });

  it("reads 'T' as Tuesday and 'Th' as Thursday, never both", async () => {
    const tables = baseTables();
    tables.golf_player_classes.push(classRow({ days: ['T'] }));
    const supabase = createStubClient(tables);

    const onTuesday = await getUserBusyPeriods('u1', ...aroundDay(TUESDAY), supabase);
    const onThursday = await getUserBusyPeriods('u1', ...dayWindow(THURSDAY), supabase);

    expect(onTuesday).toHaveLength(1);
    expect(onThursday).toHaveLength(0);
  });

  it('does not mark the player busy outside the class\'s term', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push(classRow());
    // A Monday in July — Fall 2026 has not started. A weekly rule with no end
    // date would happily claim it.
    const [start, end] = dayWindow(new Date(2026, 6, 13));

    const busy = await getUserBusyPeriods('u1', start, end, createStubClient(tables));

    expect(busy).toHaveLength(0);
  });

  it('ends an unsynced class with the team’s own term and skips its breaks (classes-02)', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push(classRow());
    tables.golf_team_terms = [{ team_id: 't1', label: 'Fall 2026', classes_start: '2026-08-17', classes_end: '2026-12-04', time_zone: TEAM_TZ }];
    tables.golf_class_exceptions = [{ team_id: 't1', player_id: null, kind: 'off', starts_on: '2026-11-23', ends_on: '2026-11-27' }];
    const supabase = createStubClient(tables);

    expect(await getUserBusyPeriods('u1', ...aroundDay(new Date(2026, 10, 25)), supabase)).toHaveLength(0);
    expect(await getUserBusyPeriods('u1', ...aroundDay(new Date(2026, 11, 9)), supabase)).toHaveLength(0);
    expect(await getUserBusyPeriods('u1', ...aroundDay(new Date(2026, 10, 30)), supabase)).toHaveLength(1);
    // Before the usual start of a fall term, inside the team's.
    expect(await getUserBusyPeriods('u1', ...aroundDay(new Date(2026, 7, 19)), supabase)).toHaveLength(1);
  });

  it('still expands a class whose term is unknown, within the query window', async () => {
    // REVERSED 2026-08-07, deliberately. This asserted `toHaveLength(0)` — that
    // an unreadable term expands to NOTHING rather than to a guess. The
    // reasoning was sound and the measurement behind it was missing: EVERY one
    // of the 43 golf_player_classes rows in production has `semester = NULL`,
    // so the refusal fired 100% of the time and class-conflict detection was
    // dead platform-wide. "Find a time" scheduled coaches straight over
    // players' lectures, silently.
    //
    // Expanding is bounded by the caller's own window (see the next test), so
    // the worst case is a finished class still reading as busy — visible and
    // correctable. A missed conflict is neither, and on a scheduling surface
    // that is the more expensive error.
    const tables = baseTables();
    tables.golf_player_classes.push(classRow({ semester: null }));
    const [start, end] = aroundDay(MONDAY);

    const busy = await getUserBusyPeriods('u1', start, end, createStubClient(tables));

    expect(busy).toHaveLength(1);
    expect(busy[0]?.type).toBe('class');
  });

  it('a term-less class is still bounded by the query window, not unbounded', async () => {
    // The guard the reversal above must not lose: no term means "use the
    // caller's window", never "walk forever". A window containing no meeting
    // day yields nothing.
    const tables = baseTables();
    // classRow() meets Monday/Wednesday; ask about a Sunday.
    const sunday = new Date(MONDAY); sunday.setDate(sunday.getDate() - 1);
    tables.golf_player_classes.push(classRow({ semester: null }));
    const [start, end] = dayWindow(sunday);

    const busy = await getUserBusyPeriods('u1', start, end, createStubClient(tables));

    expect(busy).toHaveLength(0);
  });

  it('does not double-count a class that already has synced calendar rows', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push(classRow());
    const [start, end] = dayWindow(MONDAY);
    const synced = new Date(MONDAY); synced.setHours(9, 0, 0, 0);
    const syncedEnd = new Date(MONDAY); syncedEnd.setHours(10, 15, 0, 0);
    tables.golf_events.push({
      id: 'ev-1', team_id: 't1', title: 'MATH 2415: Calculus III', status: 'confirmed',
      start_time: synced.toISOString(), end_time: syncedEnd.toISOString(),
      created_by: null, description: 'Instructor: Dr. Who\n[class:cls-1]',
    });

    const busy = await getUserBusyPeriods('u1', start, end, createStubClient(tables));

    // One block, from the synced row — not a merged duplicate with a doubled title.
    expect(busy).toHaveLength(1);
    expect(busy[0]!.title).toBe('MATH 2415: Calculus III');
    expect(busy[0]!.eventId).toBe('ev-1');
  });

  it('preserves overlapping source intervals and their event ids for conflict details', async () => {
    const tables = baseTables();
    tables.golf_events.push(
      {
        id: 'ev-one', team_id: 't1', title: 'Practice', status: 'confirmed',
        start_time: '2026-06-10T18:00:00+00:00', end_time: '2026-06-10T20:00:00+00:00',
        created_by: null, description: null,
      },
      {
        id: 'ev-two', team_id: 't1', title: 'Film Session', status: 'confirmed',
        start_time: '2026-06-10T19:00:00+00:00', end_time: '2026-06-10T21:00:00+00:00',
        created_by: null, description: null,
      },
    );

    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-06-10T18:00:00Z'),
      new Date('2026-06-10T22:00:00Z'),
      createStubClient(tables),
    );

    expect(busy.map((period) => period.eventId)).toEqual(['ev-one', 'ev-two']);
  });

  it('applies an academic exclusion to a materialized class occurrence', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push({ id: 'cls-excluded', player_id: 'p1', class_name: 'Biology' });
    tables.golf_events.push({
      id: 'ev-class', team_id: 't1', title: 'Biology', status: 'confirmed',
      start_time: '2026-06-10T13:00:00+00:00', end_time: '2026-06-10T14:00:00+00:00',
      created_by: null, description: '[class:cls-excluded]',
    });
    (tables as Record<string, Row[]>).golf_academic_exclusions = [
      { player_id: 'p1', start_date: '2026-06-10', end_date: '2026-06-10' },
    ];

    const result = await getUserBusyPeriodsWithStatus(
      'u1',
      new Date('2026-06-10T12:00:00Z'),
      new Date('2026-06-10T15:00:00Z'),
      createStubClient(tables),
    );

    expect(result.periods).toEqual([]);
    expect(result.partial).toBe(false);
  });

  it('applies an academic exclusion to an unsynced recurring class occurrence', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push({
      id: 'cls-unsynced', player_id: 'p1', class_name: 'Biology',
      days: ['W'], start_time: '09:00', end_time: '10:00', semester: null,
    });
    (tables as Record<string, Row[]>).golf_academic_exclusions = [
      { player_id: 'p1', start_date: '2026-06-10', end_date: '2026-06-10' },
    ];

    const result = await getUserBusyPeriodsWithStatus(
      'u1',
      new Date('2026-06-10T00:00:00Z'),
      new Date('2026-06-11T00:00:00Z'),
      createStubClient(tables),
    );

    expect(result.periods).toEqual([]);
    expect(result.partial).toBe(false);
  });

  it('marks availability partial when academic exclusions cannot be read', async () => {
    const tables = baseTables();
    tables.golf_player_classes.push({
      id: 'cls-unsynced', player_id: 'p1', class_name: 'Biology',
      days: ['W'], start_time: '09:00', end_time: '10:00', semester: null,
    });
    (tables as Record<string, Row[]>).golf_academic_exclusions = [];
    const original = createStubClient(tables);
    const supabase = {
      ...original,
      from(table: string) {
        if (table !== 'golf_academic_exclusions') return original.from(table);
        return {
          select: () => ({
            eq: () => ({
              lte: () => ({
                gte: async () => ({ data: null, error: { message: 'timeout' } }),
              }),
            }),
          }),
        };
      },
    } as unknown as SupabaseClient;

    const result = await getUserBusyPeriodsWithStatus(
      'u1',
      new Date('2026-06-10T00:00:00Z'),
      new Date('2026-06-11T00:00:00Z'),
      supabase,
    );

    expect(result.partial).toBe(true);
  });
});

describe('checkEventConflicts — timed conflict across timezones', () => {
  it('flags an existing UTC-stored timed practice against an ET-proposed window', async () => {
    const tables = baseTables();
    tables.golf_events.push({
      id: 'e1', team_id: 't1', title: 'Team Practice', status: 'scheduled',
      start_time: '2026-06-10T18:30:00+00:00', end_time: '2026-06-10T19:30:00+00:00',
      created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    // Coach proposes 2:00–4:00 PM ET on 2026-06-10 = 18:00–20:00Z (this is
    // exactly what checkScheduleConflicts builds via buildDateTimeString with
    // timezoneOffset 240).
    const proposedStart = new Date('2026-06-10T14:00-04:00');
    const proposedEnd = new Date('2026-06-10T16:00-04:00');

    const result = await checkEventConflicts(proposedStart, proposedEnd, ['p1'], supabase);

    expect(result.hasConflict).toBe(true);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]!.conflictingEvent.title).toBe('Team Practice');
  });

  it('does not flag a non-overlapping proposal and honors excludeEventId', async () => {
    const tables = baseTables();
    tables.golf_events.push({
      id: 'e1', team_id: 't1', title: 'Team Practice', status: 'scheduled',
      start_time: '2026-06-10T18:30:00+00:00', end_time: '2026-06-10T19:30:00+00:00',
      created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    // Editing e1 itself must not self-conflict.
    const editingSelf = await checkEventConflicts(
      new Date('2026-06-10T18:00:00Z'),
      new Date('2026-06-10T20:00:00Z'),
      ['p1'],
      supabase,
      { excludeEventId: 'e1' },
    );
    expect(editingSelf.hasConflict).toBe(false);
  });

  it('suggests alternatives inside the TEAM\'s working day, not the server\'s', async () => {
    // `workingHours` defaults to { start: 7, end: 19 } in conflicts.ts — an
    // explicit WALL-CLOCK intent, "7am to 7pm". generateTimeSlots realised it
    // with `setHours`, which resolves in the RUNTIME zone, and this whole path
    // is server-side: FairwayEventEditor -> checkScheduleConflicts (a server
    // action, golf.ts:4363) -> checkEventConflicts -> findCommonAvailability.
    // On Vercel the runtime is UTC, so a coach who hit a conflict was offered
    // alternative times running 03:00-15:00 Eastern.
    //
    // Until this test, findCommonAvailability, generateTimeSlots and
    // suggestedTimes had NO coverage of any kind — which is how a four-hour
    // offset sat in the suggestion path unnoticed.
    const tables = baseTables();
    tables.golf_team_settings.push({ team_id: 't1', timezone: 'America/New_York' });
    tables.golf_events.push({
      id: 'e1', team_id: 't1', title: 'Team Practice', status: 'scheduled',
      start_time: '2026-06-10T18:30:00+00:00', end_time: '2026-06-10T19:30:00+00:00',
      created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    const result = await checkEventConflicts(
      new Date('2026-06-10T14:00-04:00'),
      new Date('2026-06-10T16:00-04:00'),
      ['p1'],
      supabase,
    );

    expect(result.hasConflict).toBe(true);
    expect(result.suggestedTimes.length).toBeGreaterThan(0);

    // Every suggestion must sit inside 07:00-19:00 read in the TEAM's zone.
    // Asserted per-slot rather than on the first: the bug shifts the whole
    // grid, so a single sample could coincide with a correct hour by luck.
    for (const slot of result.suggestedTimes) {
      const hour = hourIn(slot.start, 'America/New_York');
      expect(hour).toBeGreaterThanOrEqual(7);
      expect(hour).toBeLessThan(19);
    }
  });

  it('returns every overlapping source interval with its optional event id', async () => {
    const tables = baseTables();
    tables.golf_events.push(
      {
        id: 'e-one', team_id: 't1', title: 'Practice', status: 'scheduled',
        start_time: '2026-06-10T18:00:00+00:00', end_time: '2026-06-10T19:30:00+00:00',
        created_by: 'c1',
      },
      {
        id: 'e-two', team_id: 't1', title: 'Film Session', status: 'scheduled',
        start_time: '2026-06-10T19:00:00+00:00', end_time: '2026-06-10T20:30:00+00:00',
        created_by: 'c1',
      },
    );

    const result = await checkEventConflicts(
      new Date('2026-06-10T18:30:00Z'),
      new Date('2026-06-10T20:00:00Z'),
      ['p1'],
      createStubClient(tables),
    );

    expect(result.conflicts).toHaveLength(2);
    expect(result.conflicts.map((conflict) => conflict.conflictingEvent.id)).toEqual(['e-one', 'e-two']);
  });
});

describe('coach blocked time — zone, all-day, and recurrence semantics', () => {
  function coachTables(): SeedTables {
    const tables = baseTables();
    tables.golf_coaches.push({ id: 'c1', user_id: 'u2', organization_id: 'org1' });
    tables.golf_teams.push({ id: 't1', organization_id: 'org1' });
    tables.golf_team_settings.push({ team_id: 't1', timezone: 'America/New_York' });
    return tables;
  }

  it('treats a same-day all-day block as the full team-local day', async () => {
    const tables = coachTables();
    tables.golf_coach_blocked_time.push({
      id: 'block-all-day', coach_id: 'c1', title: 'Travel', start_date: '2026-06-10', end_date: '2026-06-10',
      start_time: null, end_time: null, all_day: true, is_recurring: false,
    });

    const busy = await getUserBusyPeriods(
      'u2',
      new Date('2026-06-10T18:00:00Z'),
      new Date('2026-06-10T20:00:00Z'),
      createStubClient(tables),
    );

    expect(busy).toHaveLength(1);
    expect(busy[0]!.eventId).toBe('block-all-day');
    expect(busy[0]!.start.toISOString()).toBe('2026-06-10T04:00:00.000Z');
    expect(busy[0]!.end.toISOString()).toBe('2026-06-11T04:00:00.000Z');
  });

  it('expands recurring blocked time into a later occurrence', async () => {
    const tables = coachTables();
    tables.golf_coach_blocked_time.push({
      id: 'block-recurring', coach_id: 'c1', title: 'Weekly travel', start_date: '2024-06-12', end_date: '2024-06-12',
      // The current write path historically left this redundant flag false
      // even when it saved a valid recurrence_rule. The rule must win.
      start_time: null, end_time: null, all_day: true, is_recurring: false,
      recurrence_rule: 'RRULE:FREQ=WEEKLY;INTERVAL=1',
    });

    const busy = await getUserBusyPeriods(
      'u2',
      new Date('2026-06-17T18:00:00Z'),
      new Date('2026-06-17T20:00:00Z'),
      createStubClient(tables),
    );

    expect(busy).toHaveLength(1);
    expect(busy[0]!.eventId).toBe('block-recurring');
    expect(busy[0]!.start.toISOString()).toBe('2026-06-17T04:00:00.000Z');
  });
});

describe('findCommonAvailability — incomplete reads are fail-closed', () => {
  it('returns no suggestions when any participant identity is missing', async () => {
    const tables = baseTables();
    const slots = await findCommonAvailability(
      ['u1', 'missing-user'],
      { start: new Date('2026-06-10T00:00:00Z'), end: new Date('2026-06-11T00:00:00Z') },
      60,
      { start: 7, end: 19 },
      createStubClient(tables),
      'America/New_York',
    );

    expect(slots).toEqual([]);
  });
});

describe('periodsOverlap', () => {
  it('detects partial overlap and rejects touching-but-disjoint ranges', () => {
    const a = { start: new Date('2026-06-10T18:00:00Z'), end: new Date('2026-06-10T20:00:00Z') };
    expect(periodsOverlap(a, { start: new Date('2026-06-10T19:00:00Z'), end: new Date('2026-06-10T21:00:00Z') })).toBe(true);
    expect(periodsOverlap(a, { start: new Date('2026-06-10T20:00:00Z'), end: new Date('2026-06-10T21:00:00Z') })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Class-block timezone SOURCE (calendar audit F2)
// ---------------------------------------------------------------------------
//
// `getUserBusyPeriods` used to read the class wall-clock zone from
// `golf_teams.timezone`. That column has NO WRITER anywhere in the codebase —
// it is `NOT NULL DEFAULT 'America/New_York'` and no insert path sets it — so
// conflict detection was effectively pinned to Eastern while the calendar page,
// both iCal feeds, the dashboard and the reminder cron all honoured the coach's
// Settings choice on `golf_team_settings.timezone`.
//
// Both cases below seed `golf_teams` WITHOUT a timezone, which is what
// production actually looks like from this function's point of view: the old
// read found nothing, `classTimeZone` fell to null, and `wallClockInZone` then
// resolved the class in the RUNTIME zone — UTC on Vercel. Hence `TZ=UTC` here:
// it reproduces the server, and it makes the old behaviour (09:05Z) visibly
// wrong instead of accidentally right on an Eastern laptop.
describe('getUserBusyPeriods — class zone comes from golf_team_settings (F2)', () => {
  const ORIGINAL_TZ = process.env.TZ;
  beforeAll(() => { process.env.TZ = 'UTC'; });
  afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

  // 2026-06-10 is a Wednesday. `semester: null` is deliberate — every one of the
  // 43 production class rows has a null semester, so the expander's no-term
  // path is the real one.
  const WED = '2026-06-10';
  function seedWednesdayClass(tables: SeedTables) {
    tables.golf_teams.push({ id: 't1', organization_id: 'org1' });
    tables.golf_player_classes.push({
      id: 'cls-tz', player_id: 'p1', class_name: 'BUS 324',
      days: ['Wednesday'], start_time: '09:05', end_time: '10:20', semester: null,
    });
  }
  const windowFor = (): [Date, Date] => [
    new Date(`${WED}T00:00:00Z`),
    new Date(`${WED}T23:59:00Z`),
  ];

  it('resolves a NON-Eastern zone from golf_team_settings', async () => {
    const tables = baseTables();
    seedWednesdayClass(tables);
    tables.golf_team_settings.push({ team_id: 't1', timezone: 'America/Chicago' });

    const [min, max] = windowFor();
    const busy = await getUserBusyPeriods('u1', min, max, createStubClient(tables));
    const cls = busy.find((b) => b.type === 'class');

    expect(cls).toBeDefined();
    // 09:05 CDT (UTC-5 in June) = 14:05Z. Before the fix this was 09:05Z,
    // because the zone read came back empty and the runtime zone (UTC) won.
    expect(cls!.start.toISOString()).toBe(`${WED}T14:05:00.000Z`);
  });

  it('falls back to DEFAULT_TIMEZONE — never the runtime zone — when the team has no settings row', async () => {
    const tables = baseTables();
    seedWednesdayClass(tables);
    // No golf_team_settings row at all: the 5-of-10-teams case.

    const [min, max] = windowFor();
    const busy = await getUserBusyPeriods('u1', min, max, createStubClient(tables));
    const cls = busy.find((b) => b.type === 'class');

    expect(cls).toBeDefined();
    // 09:05 America/New_York (UTC-4 in June) = 13:05Z. The runtime zone is UTC
    // here, so a regression to the old null-means-runtime-zone path would show
    // up as 09:05Z — this assertion is what distinguishes the two.
    expect(cls!.start.toISOString()).toBe(`${WED}T13:05:00.000Z`);
  });
});

/**
 * All-day events were invisible to conflict detection.
 *
 * `golf_events` stores an all-day event as UTC midnight on its first day, with
 * `end_time` at UTC midnight on its INCLUSIVE last day (golf.ts:2302 writes the
 * coach's End Date verbatim; the editor renders it back as "Sep 3 → Sep 6").
 * This module read `[start_time, end_time || start_time]` as a literal instant
 * interval, which makes:
 *
 *   - a SINGLE-day all-day event a ZERO-LENGTH busy period, so the whole day
 *     reads as free
 *   - a MULTI-day all-day event free on its LAST day, since the interval ends
 *     at that day's opening midnight
 *
 * and the fetch window drops the row entirely once `timeMin` passes that
 * instant, so a coach scheduling 9am on the final round of a tournament was
 * told there was no conflict at all.
 *
 * Production 2026-08-17: 30 single-day and 14 multi-day all-day events, the
 * multi-day ones all tournaments. Same neglected column as #1493 and #1494.
 */
describe('getUserBusyPeriods — all-day events occupy their whole day', () => {
  // No golf_team_settings row is seeded, so the zone resolves to the
  // DEFAULT_TIMEZONE fallback, America/New_York — the state 5 of 10 production
  // teams are actually in. Mid-August is EDT (UTC-4), so local midnight is
  // 04:00Z.
  const TEAM_TZ = 'America/New_York';

  it('blocks the whole day for a single-day all-day event', async () => {
    const tables = baseTables();
    tables.golf_events.push({
      id: 'e-allday', team_id: 't1', title: 'Team Photo Day', status: 'scheduled',
      start_time: '2026-08-14T00:00:00+00:00', end_time: '2026-08-14T00:00:00+00:00',
      all_day: true, created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    // A coach looking for a 2pm ET slot on that day.
    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-08-14T18:00:00Z'),
      new Date('2026-08-14T20:00:00Z'),
      supabase,
    );

    expect(busy).toHaveLength(1);
    expect(hourIn(busy[0]!.start, TEAM_TZ)).toBe(0);
    // Ends at the NEXT day's local midnight — an exclusive end, so the block
    // covers every hour of the 14th.
    expect(busy[0]!.end.getTime() - busy[0]!.start.getTime()).toBe(24 * 60 * 60 * 1000);
    expect(periodsOverlap(
      busy[0]!,
      { start: new Date('2026-08-14T18:00:00Z'), end: new Date('2026-08-14T20:00:00Z') },
    )).toBe(true);
  });

  it('is still busy on the LAST day of a multi-day tournament', async () => {
    const tables = baseTables();
    // Transylvania Invite, as production stores it: Sep 3 through Sep 6.
    tables.golf_events.push({
      id: 'e-invite', team_id: 't1', title: 'Transylvania Invite', status: 'scheduled',
      start_time: '2026-09-03T00:00:00+00:00', end_time: '2026-09-06T00:00:00+00:00',
      all_day: true, created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    // 9am to 11am ET on the final round.
    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-09-06T13:00:00Z'),
      new Date('2026-09-06T15:00:00Z'),
      supabase,
    );

    expect(busy).toHaveLength(1);
    expect(periodsOverlap(
      busy[0]!,
      { start: new Date('2026-09-06T13:00:00Z'), end: new Date('2026-09-06T15:00:00Z') },
    )).toBe(true);
  });

  it('is not busy the day after a multi-day tournament ends', async () => {
    const tables = baseTables();
    tables.golf_events.push({
      id: 'e-invite', team_id: 't1', title: 'Transylvania Invite', status: 'scheduled',
      start_time: '2026-09-03T00:00:00+00:00', end_time: '2026-09-06T00:00:00+00:00',
      all_day: true, created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-09-07T13:00:00Z'),
      new Date('2026-09-07T15:00:00Z'),
      supabase,
    );

    expect(busy).toHaveLength(0);
  });

  it('leaves a TIMED event exactly as it was', async () => {
    const tables = baseTables();
    tables.golf_events.push({
      id: 'e-timed', team_id: 't1', title: 'Team Practice', status: 'scheduled',
      start_time: '2026-08-14T17:00:00+00:00', end_time: '2026-08-14T19:00:00+00:00',
      all_day: false, created_by: 'c1',
    });
    const supabase = createStubClient(tables);

    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-08-14T18:00:00Z'),
      new Date('2026-08-14T20:00:00Z'),
      supabase,
    );

    expect(busy).toHaveLength(1);
    expect(busy[0]!.start.toISOString()).toBe('2026-08-14T17:00:00.000Z');
    expect(busy[0]!.end.toISOString()).toBe('2026-08-14T19:00:00.000Z');
  });
});

/**
 * The user-visible artifact, end to end.
 *
 * The tests above assert `getUserBusyPeriods` output. What a coach actually
 * sees is `checkEventConflicts` — `hasConflict` in the editor's warning strip
 * and `suggestedTimes` beneath it — which runs the busy periods through
 * `findCommonAvailability` and `generateTimeSlots`. An all-day event now hands
 * that path an input shape it had never received: a 24-hour block that fully
 * ENCLOSES the working window rather than clipping it. A slot filter written
 * for partial overlaps could miss a fully-enclosing block and still offer the
 * coach 9am on the final round, with the fix landing one layer short of the
 * symptom.
 *
 * That path is also the one that hid a four-hour offset until it was given its
 * first test (see 'suggests alternatives inside the TEAM's working day').
 */
describe('checkEventConflicts — an all-day event reaches the coach', () => {
  function seedInvite() {
    const tables = baseTables();
    tables.golf_team_settings.push({ team_id: 't1', timezone: 'America/New_York' });
    tables.golf_events.push({
      id: 'e-invite', team_id: 't1', title: 'Transylvania Invite', status: 'scheduled',
      start_time: '2026-09-03T00:00:00+00:00', end_time: '2026-09-06T00:00:00+00:00',
      all_day: true, created_by: 'c1',
    });
    return createStubClient(tables);
  }

  it('reports a conflict for 9am on the tournament\'s final round', async () => {
    const result = await checkEventConflicts(
      new Date('2026-09-06T09:00-04:00'),
      new Date('2026-09-06T11:00-04:00'),
      ['p1'],
      seedInvite(),
    );

    expect(result.hasConflict).toBe(true);
    expect(result.conflicts[0]!.conflictingEvent.title).toBe('Transylvania Invite');
  });

  it('offers no alternative slot on any day the tournament runs', async () => {
    const result = await checkEventConflicts(
      new Date('2026-09-06T09:00-04:00'),
      new Date('2026-09-06T11:00-04:00'),
      ['p1'],
      seedInvite(),
    );

    // A 24-hour block ENCLOSES the 07:00–19:00 working window rather than
    // clipping it. Every suggestion must fall outside Sep 3–6 entirely.
    for (const slot of result.suggestedTimes) {
      const day = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date(slot.start));
      expect(
        ['2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06'].includes(day),
        `suggested ${day}, which is inside the tournament`,
      ).toBe(false);
    }
  });

  it('reports a conflict for a single-day all-day event', async () => {
    const tables = baseTables();
    tables.golf_team_settings.push({ team_id: 't1', timezone: 'America/New_York' });
    tables.golf_events.push({
      id: 'e-photo', team_id: 't1', title: 'Team Photo Day', status: 'scheduled',
      start_time: '2026-08-14T00:00:00+00:00', end_time: '2026-08-14T00:00:00+00:00',
      all_day: true, created_by: 'c1',
    });

    const result = await checkEventConflicts(
      new Date('2026-08-14T14:00-04:00'),
      new Date('2026-08-14T16:00-04:00'),
      ['p1'],
      createStubClient(tables),
    );

    expect(result.hasConflict).toBe(true);
    expect(result.conflicts[0]!.conflictingEvent.title).toBe('Team Photo Day');
  });

  it('still reports NO conflict the day after the tournament ends', async () => {
    const result = await checkEventConflicts(
      new Date('2026-09-07T09:00-04:00'),
      new Date('2026-09-07T11:00-04:00'),
      ['p1'],
      seedInvite(),
    );

    expect(result.hasConflict).toBe(false);
  });
});

/**
 * The trap that killed the coach-dashboard migration (#1496), pinned against
 * the fix that DID land.
 *
 * The tempting way to fix a start-only filter is to compare INSTANTS against
 * `end_time`. That reintroduces the one-day-early bug: an all-day event opens
 * at UTC midnight, and an Eastern local day runs four hours past it, so
 * "Apr 17" and "the event starting Apr 18 00:00Z" overlap as instants. Dry-run
 * against production, that predicate reported the ODAC Championship (Apr 18 →
 * Apr 21) as live on Apr 17 — the exact "all-day events show one day early"
 * report `eventCalendarDay` exists to prevent, back again.
 *
 * `eventBusyInterval` avoids it by expanding to the team's LOCAL days rather
 * than comparing raw instants. This is the assertion that says so.
 */
describe('all-day busy blocks do not bleed onto the previous local day', () => {
  function seedOdac() {
    const tables = baseTables();
    tables.golf_team_settings.push({ team_id: 't1', timezone: 'America/New_York' });
    // ODAC Championship as production stores it: Apr 18 → Apr 21 inclusive.
    tables.golf_events.push({
      id: 'e-odac', team_id: 't1', title: 'ODAC Championship', status: 'scheduled',
      start_time: '2026-04-18T00:00:00+00:00', end_time: '2026-04-21T00:00:00+00:00',
      all_day: true, created_by: 'c1',
    });
    return createStubClient(tables);
  }

  it('is free at 8pm ET the evening BEFORE the tournament starts', async () => {
    // 20:00 ET on Apr 17 is 00:00Z on Apr 18 — the instant the event's stored
    // window opens, and the exact moment an instant-overlap test goes wrong.
    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-04-17T20:00:00-04:00'),
      new Date('2026-04-17T22:00:00-04:00'),
      seedOdac(),
    );
    expect(busy).toHaveLength(0);
  });

  it('is busy on each of the four days it actually runs', async () => {
    for (const day of ['2026-04-18', '2026-04-19', '2026-04-20', '2026-04-21']) {
      const busy = await getUserBusyPeriods(
        'u1',
        new Date(`${day}T09:00:00-04:00`),
        new Date(`${day}T11:00:00-04:00`),
        seedOdac(),
      );
      expect(busy, day).toHaveLength(1);
    }
  });

  it('is free again the morning after it ends', async () => {
    const busy = await getUserBusyPeriods(
      'u1',
      new Date('2026-04-22T09:00:00-04:00'),
      new Date('2026-04-22T11:00:00-04:00'),
      seedOdac(),
    );
    expect(busy).toHaveLength(0);
  });
});
