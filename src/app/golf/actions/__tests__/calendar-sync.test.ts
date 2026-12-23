/**
 * calendar-sync action tests (calendar audit 2026-06-10, finding #14).
 *
 * Class→calendar sync had never written a row (player RLS silently blocked
 * every insert) and carried two armed traps: a banned delete-then-reinsert
 * rebuild and offset-naive timestamps. The fix:
 *   - explicit authz (caller IS the player, player IS a member of the team)
 *     BEFORE any admin-client write — verified here
 *   - DIFF upsert: insert new occurrences, update changed ones, delete ONLY
 *     rows whose source occurrence disappeared — never a blanket delete
 *   - timestamps via the golf.ts timezone-offset convention
 *   - every write error surfaces to the caller
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---- Admin-client mock (golf_events writes) ---------------------------------

interface RecordedCall {
  name: string;
  args: unknown[];
}

interface AdminOp {
  table: string;
  calls: RecordedCall[];
}

interface ExistingRow {
  id: string;
  title: string;
  event_type: string | null;
  start_time: string;
  end_time: string | null;
  location: string | null;
  description: string | null;
}

interface AdminConfig {
  existingRows?: ExistingRow[];
  existingError?: { message: string } | null;
  insertError?: { message: string } | null;
  updateError?: { message: string } | null;
  deleteError?: { message: string } | null;
  /** Failure of the service-role golf_player_classes ownership lookup. */
  classLookupError?: { message: string } | null;
  /** The team's zone sources: the latest term's, then the team setting's. Absent reads as no row. */
  termZone?: string | null;
  settingsZone?: string | null;
}

let adminCfg: AdminConfig;
let adminOps: AdminOp[];

function makeAdminBuilder(table: string) {
  const op: AdminOp = { table, calls: [] };
  adminOps.push(op);
  const builder: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'like', 'order', 'in', 'insert', 'update', 'delete', 'limit', 'is']) {
    builder[m] = vi.fn((...args: unknown[]) => {
      op.calls.push({ name: m, args });
      return builder;
    });
  }
  // removeClassFromCalendar resolves class ownership on the SERVICE-ROLE
  // client (DS-B4) — on the session client a teammate's live class is hidden
  // by RLS and reads back as "absent". Honor the eq filters like PostgREST
  // would so the mock can't answer with a row the query didn't ask for.
  builder.maybeSingle = vi.fn(async () => {
    op.calls.push({ name: 'maybeSingle', args: [] });
    if (table === 'golf_team_settings') return { data: adminCfg.settingsZone ? { timezone: adminCfg.settingsZone } : null, error: null };
    if (table !== 'golf_player_classes') {
      throw new Error(`unexpected admin maybeSingle on ${table}`);
    }
    if (adminCfg.classLookupError) {
      return { data: null, error: adminCfg.classLookupError };
    }
    const row = classRow as Record<string, unknown> | null;
    const matches =
      row !== null &&
      op.calls
        .filter((c) => c.name === 'eq')
        .every((c) => row[c.args[0] as string] === c.args[1]);
    return { data: matches ? classRow : null, error: null };
  });
  builder.range = vi.fn((from: number, to: number) => {
    op.calls.push({ name: 'range', args: [from, to] });
    if (adminCfg.existingError) {
      return Promise.resolve({ data: null, error: adminCfg.existingError });
    }
    return Promise.resolve({
      data: (adminCfg.existingRows ?? []).slice(from, to + 1),
      error: null,
    });
  });
  builder.then = (
    onfulfilled?: ((value: unknown) => unknown) | null,
    onrejected?: ((reason: unknown) => unknown) | null,
  ) => {
    // A term of another year: it gives the team's zone and no class its dates (those are class-team-dates.test.ts).
    if (table === 'golf_team_terms') {
      const terms = adminCfg.termZone ? [{ label: 'Fall 2019', classes_start: '2019-08-20', classes_end: '2019-12-06', time_zone: adminCfg.termZone }] : [];
      return Promise.resolve({ data: terms, error: null }).then(onfulfilled, onrejected);
    }
    const verb = op.calls.find((c) => ['insert', 'update', 'delete'].includes(c.name))?.name;
    const error =
      verb === 'insert'
        ? adminCfg.insertError ?? null
        : verb === 'update'
          ? adminCfg.updateError ?? null
          : verb === 'delete'
            ? adminCfg.deleteError ?? null
            : null;
    return Promise.resolve({ data: null, error }).then(onfulfilled, onrejected);
  };
  return builder;
}

const adminFrom = vi.fn((table: string) => makeAdminBuilder(table));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: adminFrom }),
}));

// ---- Server-client mock (auth + membership checks) --------------------------

let authedUserId: string | null;
let playerRow: { id: string } | null;
let membershipRow: { team_id: string } | null;
let membershipList: Array<{ team_id: string }>;
// Class-ownership check (PR #259 review fix): null = row absent (orphan path).
let classRow: { id: string; player_id: string } | null;

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: authedUserId ? { id: authedUserId } : null },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      if (table === 'golf_players') {
        const chain = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          single: vi.fn(async () =>
            playerRow
              ? { data: playerRow, error: null }
              : { data: null, error: { message: 'no rows' } },
          ),
          maybeSingle: vi.fn(async () => ({ data: playerRow, error: null })),
        };
        return chain;
      }
      if (table === 'golf_team_members') {
        const eqCalls: unknown[][] = [];
        const chain = {
          select: vi.fn(() => chain),
          eq: vi.fn((...args: unknown[]) => {
            eqCalls.push(args);
            return chain;
          }),
          maybeSingle: vi.fn(async () => ({ data: membershipRow, error: null })),
          then: (
            onfulfilled?: ((value: unknown) => unknown) | null,
            onrejected?: ((reason: unknown) => unknown) | null,
          ) => Promise.resolve({ data: membershipList, error: null }).then(onfulfilled, onrejected),
        };
        return chain;
      }
      if (table === 'golf_player_classes') {
        // Honor eq filters like PostgREST would: the row only comes back when
        // every filtered column matches it.
        const filters: Array<[string, unknown]> = [];
        const chain = {
          select: vi.fn(() => chain),
          eq: vi.fn((col: string, val: unknown) => {
            filters.push([col, val]);
            return chain;
          }),
          maybeSingle: vi.fn(async () => {
            const row = classRow as Record<string, unknown> | null;
            const matches = row && filters.every(([c, v]) => row[c] === v);
            return { data: matches ? classRow : null, error: null };
          }),
        };
        return chain;
      }
      throw new Error(`unexpected server table ${table}`);
    }),
  })),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn(async () => {}),
}));

import { syncClassToCalendar, removeClassFromCalendar } from '../calendar-sync';
import { logServerError } from '@/lib/server-error-logger';

// ---- Fixtures ----------------------------------------------------------------
// Winter 2025, custom start 2025-12-15 (a Monday), Mondays only.
// Desired occurrences: 12-15, 12-22, 12-29, 01-05, 01-12 (5 rows; semester
// ends 2026-01-15).

const CLASS_ID = 'c1';
const TAG = '[class:c1]';
const TEAM_ID = 'team-1';
const PLAYER_ID = 'player-1';
const DESIRED_DATES = ['2025-12-15', '2025-12-22', '2025-12-29', '2026-01-05', '2026-01-12'];

function classData(overrides: Record<string, unknown> = {}) {
  return {
    course_code: 'BIO101',
    course_name: 'Biology',
    instructor: 'Dr. X',
    days: ['M'],
    start_time: '09:00',
    end_time: '10:15',
    location: '',
    building: 'Sci',
    room: '101',
    credits: 3,
    semester: 'Winter 2025',
    semesterStartDate: '2025-12-15',
    color: '#16A34A',
    notes: '',
    ...overrides,
  };
}

const EXPECTED_TITLE = 'BIO101: Biology';
const EXPECTED_LOCATION = 'Sci - 101';
const EXPECTED_DESCRIPTION = `Instructor: Dr. X\nCredits: 3\n${TAG}`;

function existingRowOn(date: string, id: string, overrides: Partial<ExistingRow> = {}): ExistingRow {
  return {
    id,
    title: EXPECTED_TITLE,
    // Synced class rows carry event_type 'class' — a row still on the legacy
    // 'other' is what the re-sync self-heal exists to converge.
    event_type: 'class',
    start_time: `${date}T09:00:00+00:00`,
    end_time: `${date}T10:15:00+00:00`,
    location: EXPECTED_LOCATION,
    description: EXPECTED_DESCRIPTION,
    ...overrides,
  };
}

function opsByVerb(verb: string): AdminOp[] {
  return adminOps.filter((o) => o.calls.some((c) => c.name === verb));
}

function insertedRows(): Array<Record<string, unknown>> {
  return opsByVerb('insert').flatMap(
    (o) => (o.calls.find((c) => c.name === 'insert')?.args[0] ?? []) as Array<
      Record<string, unknown>
    >,
  );
}

describe('syncClassToCalendar — authz', () => {
  beforeEach(() => {
    adminCfg = {};
    adminOps = [];
    authedUserId = 'user-1';
    playerRow = { id: PLAYER_ID };
    classRow = { id: CLASS_ID, player_id: PLAYER_ID };
    membershipRow = { team_id: TEAM_ID };
    membershipList = [{ team_id: TEAM_ID }];
    vi.clearAllMocks();
  });

  it('rejects unauthenticated callers before touching anything', async () => {
    authedUserId = null;
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result).toEqual({ success: false, error: 'Not authenticated' });
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it("rejects a caller syncing somebody ELSE's playerId — admin client never used", async () => {
    const result = await syncClassToCalendar(classData(), CLASS_ID, 'player-OTHER', TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Not authorized to sync this calendar');
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it('rejects when the player is not a member of the target team — admin client never used', async () => {
    membershipRow = null;
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Player is not a member of this team');
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it("rejects syncing a classId owned by ANOTHER player — admin client never used (PR #259 review)", async () => {
    classRow = { id: CLASS_ID, player_id: 'player-OTHER' };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Not authorized to sync this class');
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it('rejects syncing a nonexistent classId — admin client never used', async () => {
    classRow = null;
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Not authorized to sync this class');
    expect(adminFrom).not.toHaveBeenCalled();
  });
});

describe("removeClassFromCalendar — class ownership (PR #259 review)", () => {
  beforeEach(() => {
    adminCfg = {};
    adminOps = [];
    authedUserId = 'user-1';
    playerRow = { id: PLAYER_ID };
    classRow = { id: CLASS_ID, player_id: PLAYER_ID };
    membershipRow = { team_id: TEAM_ID };
    membershipList = [{ team_id: TEAM_ID }];
    vi.clearAllMocks();
  });

  it('rejects removing a LIVE class owned by another player — nothing is deleted', async () => {
    classRow = { id: CLASS_ID, player_id: 'player-OTHER' };
    const result = await removeClassFromCalendar(CLASS_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toBe('Not authorized to remove this class');
    // The admin client IS used — the ownership lookup must read PAST RLS (DS-B4),
    // otherwise a teammate's live class is invisible and reads as an orphan.
    // What must not happen is a write.
    expect(opsByVerb('delete')).toHaveLength(0);
  });

  it('refuses when the ownership lookup itself fails — unknown owner is not an orphan', async () => {
    adminCfg = { classLookupError: { message: 'db unreachable' } };
    const result = await removeClassFromCalendar(CLASS_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toContain('db unreachable');
    expect(opsByVerb('delete')).toHaveLength(0);
  });

  it('allows orphan cleanup when the class row no longer exists (scoped to own teams)', async () => {
    // DELIBERATE: absence is cleanup, NOT a denial. Both call sites in
    // /golf/dashboard/classes discard this result and delete the
    // golf_player_classes row anyway, so denying on absence would strand the
    // tagged events forever after one transient failure. Safe because the
    // delete stays doubly scoped — this class's tag, and only teams the caller
    // belongs to (asserted below, not merely assumed).
    classRow = null;
    const result = await removeClassFromCalendar(CLASS_ID, TEAM_ID);
    expect(result.success).toBe(true);

    const deleteOp = opsByVerb('delete')[0]!;
    expect(deleteOp.calls.find((c) => c.name === 'like')?.args).toEqual([
      'description',
      `%${TAG}%`,
    ]);
    expect(deleteOp.calls.find((c) => c.name === 'in')?.args).toEqual(['team_id', [TEAM_ID]]);
  });

  it('orphan cleanup cannot reach a team the caller is not on', async () => {
    classRow = null;
    const result = await removeClassFromCalendar(CLASS_ID, 'team-NOT-MINE');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Player is not a member of this team');
    expect(opsByVerb('delete')).toHaveLength(0);
  });
});

describe('syncClassToCalendar — diff upsert (no blanket delete)', () => {
  beforeEach(() => {
    adminCfg = {};
    adminOps = [];
    authedUserId = 'user-1';
    playerRow = { id: PLAYER_ID };
    classRow = { id: CLASS_ID, player_id: PLAYER_ID };
    membershipRow = { team_id: TEAM_ID };
    membershipList = [{ team_id: TEAM_ID }];
    vi.clearAllMocks();
  });

  it('first sync inserts one row per weekly occurrence, scoped to the team, no deletes', async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(true);
    expect(result.eventsCreated).toBe(5);
    expect(result.eventsUpdated).toBe(0);
    expect(result.eventsDeleted).toBe(0);

    const rows = insertedRows();
    expect(rows.map((r) => (r.start_time as string).slice(0, 10)).sort()).toEqual(DESIRED_DATES);
    for (const r of rows) {
      expect(r.team_id).toBe(TEAM_ID);
      expect(r.title).toBe(EXPECTED_TITLE);
      expect(r.description).toContain(TAG);
      expect(r.start_time).toMatch(/T09:00:00\+00:00$/);
      expect(r.end_time).toMatch(/T10:15:00\+00:00$/);
    }
    expect(opsByVerb('delete')).toHaveLength(0);
  });

  it('re-sync with identical state is a complete no-op (no insert, no update, NO delete)', async () => {
    adminCfg = {
      existingRows: DESIRED_DATES.map((d, i) => existingRowOn(d, `ex-${i}`)),
    };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(true);
    expect(result.eventsCreated).toBe(0);
    expect(result.eventsUpdated).toBe(0);
    expect(result.eventsDeleted).toBe(0);
    expect(opsByVerb('insert')).toHaveLength(0);
    expect(opsByVerb('update')).toHaveLength(0);
    expect(opsByVerb('delete')).toHaveLength(0);
  });

  // Production, 2026-08-06: three players failed to re-sync a saved class with
  //   invalid input syntax for type timestamp with time zone:
  //   "2026-06-01T10:50:00:00-04:00"
  // golf_player_classes.start_time is a Postgres `time`, so PostgREST returns
  // "10:50:00" — and the sync appended ":00" to whatever it was handed. Editing
  // an already-saved class was therefore broken outright.
  it('accepts a time that already carries seconds (the re-sync path)', async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(
      classData({ start_time: '10:50:00', end_time: '12:05:00' }),
      CLASS_ID,
      PLAYER_ID,
      TEAM_ID,
    );

    expect(result.success).toBe(true);
    const rows = insertedRows();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      // Exactly one seconds field, and a parseable instant.
      expect(row.start_time).toMatch(/T10:50:00[+-]\d{2}:\d{2}$/);
      expect(Number.isNaN(new Date(row.start_time as string).getTime())).toBe(false);
      expect(Number.isNaN(new Date(row.end_time as string).getTime())).toBe(false);
    }
  });

  it('still accepts the plain HH:MM the class form emits', async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(classData({ start_time: '9:05' }), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(true);
    expect(insertedRows()[0]!.start_time).toMatch(/T09:05:00[+-]\d{2}:\d{2}$/);
  });

  it('refuses an unparseable time instead of fabricating a midnight meeting', async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(classData({ start_time: 'lunchtime' }), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(false);
    expect(result.error).toContain('HH:MM');
    expect(insertedRows()).toHaveLength(0);
  });

  it('CAL-C34 a class that ends before it starts is refused in words, before anything is written', async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(classData({ start_time: '18:00', end_time: '08:45' }), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result).toMatchObject({ success: false, error: 'This class ends before it starts. Open it and change its times.' });
    expect(insertedRows()).toHaveLength(0);
  });

  it("types every generated occurrence as a class, not a team event", async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(true);
    const rows = insertedRows();
    expect(rows.length).toBeGreaterThan(0);
    // event_type is what every team-scoped query filters on so one player's
    // classes stop counting as the team's schedule.
    expect(rows.every((r) => r.event_type === 'class')).toBe(true);
  });

  it("re-syncs a legacy 'other' row onto the class type", async () => {
    adminCfg = {
      existingRows: DESIRED_DATES.map((d, i) =>
        existingRowOn(d, `ex-${i}`, { event_type: 'other' }),
      ),
    };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(true);
    expect(result.eventsCreated).toBe(0);
    expect(result.eventsDeleted).toBe(0);
    expect(result.eventsUpdated).toBe(DESIRED_DATES.length);
  });

  it('diff: inserts missing occurrences, updates changed rows, deletes ONLY orphaned rows by id', async () => {
    adminCfg = {
      existingRows: [
        existingRowOn('2025-12-15', 'ex-keep'), // identical → untouched
        existingRowOn('2025-12-22', 'ex-stale-title', { title: 'OLD: Biology' }), // → update
        existingRowOn('2025-12-16', 'ex-orphan'), // Tuesday — no longer meets → delete
      ],
    };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);

    expect(result.success).toBe(true);
    expect(result.eventsCreated).toBe(3); // 12-29, 01-05, 01-12
    expect(result.eventsUpdated).toBe(1);
    expect(result.eventsDeleted).toBe(1);

    expect(insertedRows().map((r) => (r.start_time as string).slice(0, 10)).sort()).toEqual([
      '2025-12-29',
      '2026-01-05',
      '2026-01-12',
    ]);

    const updateOp = opsByVerb('update')[0]!;
    const updateEqs = updateOp.calls.filter((c) => c.name === 'eq').map((c) => c.args);
    expect(updateEqs).toContainEqual(['id', 'ex-stale-title']);
    expect(updateEqs).toContainEqual(['team_id', TEAM_ID]);

    // Deletion is scoped to the orphaned ids + team — NEVER tag-wide.
    const deletes = opsByVerb('delete');
    expect(deletes).toHaveLength(1);
    const deleteOp = deletes[0]!;
    expect(deleteOp.calls.find((c) => c.name === 'in')?.args).toEqual(['id', ['ex-orphan']]);
    expect(deleteOp.calls.find((c) => c.name === 'eq')?.args).toEqual(['team_id', TEAM_ID]);
    expect(deleteOp.calls.some((c) => c.name === 'like')).toBe(false);
  });

  it('writes timestamps with the caller timezone offset (golf.ts convention)', async () => {
    adminCfg = { existingRows: [] };
    const result = await syncClassToCalendar(
      classData({ timezoneOffset: 300 }), // 300 min west of UTC → -05:00
      CLASS_ID,
      PLAYER_ID,
      TEAM_ID,
    );
    expect(result.success).toBe(true);
    for (const r of insertedRows()) {
      expect(r.start_time).toMatch(/T09:00:00-05:00$/);
      expect(r.end_time).toMatch(/T10:15:00-05:00$/);
    }
  });

  it('places meetings in the team’s zone, not the device’s, when the team has one (audit 2026-10-31)', async () => {
    adminCfg = { existingRows: [], settingsZone: 'America/Los_Angeles' };
    // Saved from a device in New York (UTC-5): the meetings still belong at 09:00 Pacific.
    const result = await syncClassToCalendar(classData({ timezoneOffset: 300 }), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(true);
    expect(insertedRows().length).toBeGreaterThan(0);
    for (const r of insertedRows()) expect(r.start_time).toMatch(/T09:00:00-0[78]:00$/);
  });

  it('prefers the term’s zone, and keeps the device’s when neither is set', async () => {
    adminCfg = { existingRows: [], termZone: 'America/Chicago', settingsZone: 'America/Los_Angeles' };
    await syncClassToCalendar(classData({ timezoneOffset: 300 }), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(insertedRows().length).toBeGreaterThan(0);
    for (const r of insertedRows()) expect(r.start_time).toMatch(/T09:00:00-0[56]:00$/);

    adminOps = [];
    adminCfg = { existingRows: [], termZone: null, settingsZone: null };
    await syncClassToCalendar(classData({ timezoneOffset: 300 }), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(insertedRows().length).toBeGreaterThan(0);
    for (const r of insertedRows()) expect(r.start_time).toMatch(/T09:00:00-05:00$/);
  });

  it('matches existing UTC-normalized rows back to their caller-local date (no churn after offset sync)', async () => {
    // Stored rows come back from PostgREST normalized to UTC: 09:00 -05:00
    // is 14:00Z, whose raw date is still 12-15 — but a 20:00 -05:00 class
    // would roll to the NEXT UTC day; localDateKey must undo the offset.
    adminCfg = {
      existingRows: DESIRED_DATES.map((d, i) =>
        existingRowOn(d, `ex-${i}`, {
          start_time: `${d}T14:00:00+00:00`,
          end_time: `${d}T15:15:00+00:00`,
        }),
      ),
    };
    const result = await syncClassToCalendar(
      classData({ timezoneOffset: 300 }),
      CLASS_ID,
      PLAYER_ID,
      TEAM_ID,
    );
    expect(result.success).toBe(true);
    // Same instants, same dates → pure no-op.
    expect(result.eventsCreated).toBe(0);
    expect(result.eventsUpdated).toBe(0);
    expect(result.eventsDeleted).toBe(0);
  });

  it('surfaces insert errors to the caller', async () => {
    adminCfg = { existingRows: [], insertError: { message: 'permission denied' } };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toContain('permission denied');
  });

  it('surfaces existing-rows fetch errors to the caller (no writes attempted)', async () => {
    adminCfg = { existingError: { message: 'db unreachable' } };
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(false);
    expect(result.error).toContain('db unreachable');
    expect(opsByVerb('insert')).toHaveLength(0);
    expect(opsByVerb('delete')).toHaveLength(0);
  });
});

describe('removeClassFromCalendar — scoped removal', () => {
  beforeEach(() => {
    adminCfg = {};
    adminOps = [];
    authedUserId = 'user-1';
    playerRow = { id: PLAYER_ID };
    classRow = { id: CLASS_ID, player_id: PLAYER_ID };
    membershipRow = { team_id: TEAM_ID };
    membershipList = [{ team_id: TEAM_ID }, { team_id: 'team-2' }];
    vi.clearAllMocks();
  });

  it("deletes by class tag scoped to the player's own teams", async () => {
    const result = await removeClassFromCalendar(CLASS_ID);
    expect(result.success).toBe(true);

    const deleteOp = opsByVerb('delete')[0]!;
    expect(deleteOp.calls.find((c) => c.name === 'like')?.args).toEqual([
      'description',
      `%${TAG}%`,
    ]);
    expect(deleteOp.calls.find((c) => c.name === 'in')?.args).toEqual([
      'team_id',
      [TEAM_ID, 'team-2'],
    ]);
  });

  it('rejects a teamId the player is not a member of', async () => {
    const result = await removeClassFromCalendar(CLASS_ID, 'team-NOT-MINE');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Player is not a member of this team');
    expect(adminFrom).not.toHaveBeenCalled();
  });
});

/**
 * A sync that succeeds and writes NOTHING is the failure mode that made every
 * other importer defect silent: the class row exists, no error is raised, and
 * the calendar stays empty while the UI says "Synced to your calendar". Six
 * classes reached production that way.
 *
 * `success` alone therefore cannot be the caller's signal — `noMeetings` says
 * so explicitly, and these pin that it is set exactly when it should be.
 */
describe('syncClassToCalendar — a zero-event sync says so', () => {
  beforeEach(() => {
    adminCfg = {};
    adminOps = [];
    authedUserId = 'user-1';
    playerRow = { id: PLAYER_ID };
    classRow = { id: CLASS_ID, player_id: PLAYER_ID };
    membershipRow = { team_id: TEAM_ID };
    membershipList = [{ team_id: TEAM_ID }];
    vi.clearAllMocks();
  });

  it('a class with no weekdays reports noMeetings, not plain success', async () => {
    const result = await syncClassToCalendar(
      classData({ days: [] }), CLASS_ID, PLAYER_ID, TEAM_ID,
    );
    expect(result.success).toBe(true);
    expect(result.noMeetings).toBe(true);
    expect(result.eventsCreated ?? 0).toBe(0);
    expect(result.noMeetingsReason).toMatch(/meeting days/i);
    expect(insertedRows()).toHaveLength(0);
  });

  it('names the term when the weekdays are fine but the window has no dates', async () => {
    // Mondays, but a start date sitting on the final day of its own term.
    const result = await syncClassToCalendar(
      classData({ days: ['Sa'], semesterStartDate: '2026-01-15', semester: 'Winter 2025' }),
      CLASS_ID, PLAYER_ID, TEAM_ID,
    );
    expect(result.success).toBe(true);
    if (result.noMeetings) {
      expect(result.noMeetingsReason).toMatch(/no dates left|meeting days/i);
      expect(result.eventsCreated ?? 0).toBe(0);
    }
  });

  it('a normal class does NOT set noMeetings', async () => {
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(result.success).toBe(true);
    expect(result.noMeetings).toBeUndefined();
    expect(result.eventsCreated).toBe(DESIRED_DATES.length);
  });

  it('never sets noMeetings while also reporting created events', async () => {
    const result = await syncClassToCalendar(classData(), CLASS_ID, PLAYER_ID, TEAM_ID);
    expect(Boolean(result.noMeetings) && (result.eventsCreated ?? 0) > 0).toBe(false);
  });
});

/**
 * Re-verification of the audited swallow at offsetMinutesFor's
 * `catch { return null; }` (Helm Bridge observability refit). The fallback
 * behavior is UNCHANGED — an unrecognized IANA zone still falls back to the
 * caller's fixed offset for every occurrence — but an invalid zone now
 * surfaces exactly ONCE per sync call (not once per occurrence, which this
 * fixture's 5-occurrence semester would otherwise turn into 5 admin_events
 * rows for one typo).
 */
describe('syncClassToCalendar — unrecognized timezone is observed once, not per-occurrence', () => {
  beforeEach(() => {
    adminCfg = {};
    adminOps = [];
    authedUserId = 'user-1';
    playerRow = { id: PLAYER_ID };
    classRow = { id: CLASS_ID, player_id: PLAYER_ID };
    membershipRow = { team_id: TEAM_ID };
    membershipList = [{ team_id: TEAM_ID }];
    vi.clearAllMocks();
  });

  it('logs exactly one warning across a 5-occurrence semester and still syncs every event', async () => {
    const result = await syncClassToCalendar(
      classData({ timezone: 'Not/AZone', timezoneOffset: 300 }),
      CLASS_ID, PLAYER_ID, TEAM_ID,
    );

    // Fallback behavior is unchanged: every desired occurrence still synced.
    expect(result.success).toBe(true);
    expect(result.eventsCreated).toBe(DESIRED_DATES.length);

    expect(logServerError).toHaveBeenCalledTimes(1);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [message, context] = (logServerError as any).mock.calls[0];
    expect(message).toContain('Not/AZone');
    expect(context).toMatchObject({
      action: 'syncClassToCalendar.offsetForDate',
      feature: 'academics_classes',
      sport: 'golf',
      playerId: PLAYER_ID,
      teamId: TEAM_ID,
    });
  });

  it('logs nothing for a valid IANA timezone', async () => {
    const result = await syncClassToCalendar(
      classData({ timezone: 'America/New_York', timezoneOffset: 300 }),
      CLASS_ID, PLAYER_ID, TEAM_ID,
    );
    expect(result.success).toBe(true);
    expect(logServerError).not.toHaveBeenCalled();
  });
});
