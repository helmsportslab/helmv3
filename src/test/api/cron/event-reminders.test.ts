/**
 * Event-reminders cron route tests (calendar audit 2026-06-10, findings
 * #3 / #13 / #27).
 *
 * Extended 2026-07-25 for per-team lead times (migration 20260725150000).
 *
 * Verifies the hourly-window contract the route was designed around:
 *   - the default leads (24h / 60min) produce the expected reminder rows
 *     (early + late as separate notification types)
 *   - a team's OWN configured leads drive its events, independently of other
 *     teams in the same run, and a team with reminders disabled gets nothing
 *   - user-facing copy is generated from the real lead, so a 3-day reminder is
 *     never announced as "Tomorrow" just because the slot is still named
 *     event_reminder_24h
 *   - fan-out is AWAITED before marking: a failed push/email send is NOT
 *     marked sent (no golf_calendar_notifications row → retried next tick)
 *   - declined attendees, players off the active roster (calendar audit F6) and
 *     already-reminded (event,user) pairs are skipped
 *   - platform-wide event fetch is paginated past the PostgREST 1000-row cap
 *   - idempotent upsert options (onConflict + ignoreDuplicates)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

// ---- Mock harness -----------------------------------------------------------
// A recording admin-client. Every from(table) returns a fresh builder whose
// filter methods record (name, args) and whose .range(from, to) resolves a
// page sliced from the rows the dispatcher computes for that table — i.e. the
// mock honors the route's own filters (windows, .in() chunks) like the DB.

interface EventRow {
  id: string;
  title: string;
  start_time: string;
  location: string | null;
  cancelled_at: string | null;
  status: string | null;
  team_id: string;
  /** `'class'` marks a synced personal class meeting — see class-events.ts. */
  event_type?: string | null;
  /** The event asks for replies; reminders go only to these. */
  requires_rsvp?: boolean | null;
  end_time?: string | null;
  all_day?: boolean | null;
}

/** Per-team reminder lead times (migration 20260725150000). */
interface TeamSettingsRow {
  team_id: string;
  event_reminders_enabled?: boolean | null;
  event_reminder_early_hours?: number | null;
  event_reminder_late_minutes?: number | null;
  /** Team display zone. Optional because 5 of 10 production teams have no
   *  golf_team_settings row at all, so absent is the common case. */
  timezone?: string | null;
}

interface AttendanceRow {
  event_id: string;
  player_id: string;
  status: string | null;
}

interface MockConfig {
  events?: EventRow[];
  teamSettings?: TeamSettingsRow[];
  attendance?: AttendanceRow[];
  players?: Array<{ id: string; user_id: string | null }>;
  existingNotifications?: Array<{ event_id: string; user_id: string; notification_type: string }>;
  users?: Array<{ id: string; email: string | null }>;
  upsertError?: { message: string } | null;
  /**
   * `golf_team_members` rows. Omitted, every attendee is an active member of its event's team (the common case), so
   * fixtures written before the roster filter (calendar audit F6) still describe what they did.
   */
  members?: Array<{ team_id: string; player_id: string; status: string }>;
}

interface RecordedCall {
  name: string;
  args: unknown[];
}

interface UpsertRecord {
  rows: Array<Record<string, unknown>>;
  options: Record<string, unknown> | undefined;
}

const upserts: UpsertRecord[] = [];
const rangeCalls: Array<{ table: string; from: number; to: number }> = [];
const updates: Array<{ table: string; values: Record<string, unknown>; calls: RecordedCall[] }> = [];

function getFilterArg(calls: RecordedCall[], name: string): unknown[] | undefined {
  return calls.find((c) => c.name === name)?.args;
}

function makeClient(cfg: MockConfig) {
  function rowsFor(table: string, calls: RecordedCall[]): Array<Record<string, unknown>> {
    switch (table) {
      case 'golf_events': {
        const gt = getFilterArg(calls, 'gt')?.[1] as string;
        const lte = getFilterArg(calls, 'lte')?.[1] as string;
        // Every `.neq()` the route issues is honored, rather than one of them
        // being hardcoded here. The mock's whole contract is that it filters
        // like the DB does; a hardcoded `status !== 'cancelled'` meant a route
        // that FORGOT a neq still behaved in tests as though it had one.
        const neqs = calls
          .filter((c) => c.name === 'neq')
          .map((c) => [c.args[0] as string, c.args[1] as unknown] as const);
        const eqs = calls
          .filter((c) => c.name === 'eq')
          .map((c) => [c.args[0] as string, c.args[1] as unknown] as const);
        return (cfg.events ?? []).filter(
          (e) =>
            e.start_time > gt &&
            e.start_time <= lte &&
            e.cancelled_at === null &&
            neqs.every(([col, val]) => (e as unknown as Record<string, unknown>)[col] !== val) &&
            eqs.every(([col, val]) => (e as unknown as Record<string, unknown>)[col] === val),
        ) as unknown as Array<Record<string, unknown>>;
      }
      case 'golf_event_attendance': {
        const ids = (getFilterArg(calls, 'in')?.[1] ?? []) as string[];
        return (cfg.attendance ?? []).filter((a) =>
          ids.includes(a.event_id),
        ) as unknown as Array<Record<string, unknown>>;
      }
      case 'golf_players': {
        const ids = (getFilterArg(calls, 'in')?.[1] ?? []) as string[];
        return (cfg.players ?? []).filter((p) => ids.includes(p.id)) as unknown as Array<
          Record<string, unknown>
        >;
      }
      case 'golf_calendar_notifications': {
        const kind = getFilterArg(calls, 'eq')?.[1] as string;
        const ids = (getFilterArg(calls, 'in')?.[1] ?? []) as string[];
        return (cfg.existingNotifications ?? []).filter(
          (n) => n.notification_type === kind && ids.includes(n.event_id),
        ) as unknown as Array<Record<string, unknown>>;
      }
      case 'golf_team_settings': {
        const ids = (getFilterArg(calls, 'in')?.[1] ?? []) as string[];
        return (cfg.teamSettings ?? []).filter((t) =>
          ids.includes(t.team_id),
        ) as unknown as Array<Record<string, unknown>>;
      }
      case 'golf_team_members': {
        const ids = (getFilterArg(calls, 'in')?.[1] ?? []) as string[];
        const status = calls.find((c) => c.name === 'eq' && c.args[0] === 'status')?.args[1];
        const members =
          cfg.members ??
          (cfg.attendance ?? []).map((a) => ({
            team_id: (cfg.events ?? []).find((e) => e.id === a.event_id)?.team_id ?? '',
            player_id: a.player_id,
            status: 'active',
          }));
        return members.filter((m) => ids.includes(m.team_id) && (status === undefined || m.status === status)) as unknown as Array<
          Record<string, unknown>
        >;
      }
      case 'users': {
        const ids = (getFilterArg(calls, 'in')?.[1] ?? []) as string[];
        return (cfg.users ?? []).filter((u) => ids.includes(u.id)) as unknown as Array<
          Record<string, unknown>
        >;
      }
      default:
        throw new Error(`unexpected table ${table}`);
    }
  }

  function makeBuilder(table: string) {
    const calls: RecordedCall[] = [];
    const builder: Record<string, unknown> = {};
    for (const m of ['select', 'gt', 'lte', 'is', 'neq', 'order', 'eq', 'in']) {
      builder[m] = vi.fn((...args: unknown[]) => {
        calls.push({ name: m, args });
        return builder;
      });
    }
    builder.range = vi.fn((from: number, to: number) => {
      rangeCalls.push({ table, from, to });
      const all = rowsFor(table, calls);
      return Promise.resolve({ data: all.slice(from, to + 1), error: null });
    });
    builder.update = vi.fn((values: Record<string, unknown>) => {
      const record = { table, values, calls };
      updates.push(record);
      const write: Record<string, unknown> = {
        then: (ok: (v: { error: null }) => unknown) => Promise.resolve({ error: null }).then(ok),
      };
      for (const m of ['in', 'is', 'eq']) {
        write[m] = vi.fn((...args: unknown[]) => {
          calls.push({ name: m, args });
          return write;
        });
      }
      return write;
    });
    builder.upsert = vi.fn(
      (rows: Array<Record<string, unknown>>, options?: Record<string, unknown>) => {
        upserts.push({ rows, options });
        return Promise.resolve({ error: cfg.upsertError ?? null });
      },
    );
    return builder;
  }

  return {
    from: vi.fn((table: string) => makeBuilder(table)),
  };
}

let currentClient: ReturnType<typeof makeClient>;

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => currentClient,
}));

const sendPushMock = vi.fn();
const sendEmailMock = vi.fn();
vi.mock('@/lib/notifications/push', () => ({
  sendPushNotification: (...args: unknown[]) => sendPushMock(...args),
}));
vi.mock('@/lib/notifications/email', () => ({
  sendEmailNotification: (...args: unknown[]) => sendEmailMock(...args),
}));

vi.mock('@/lib/server-error-logger', () => ({
  logServerError: vi.fn().mockResolvedValue(undefined),
  logServerEvent: vi.fn().mockResolvedValue(undefined),
}));

import { GET } from '@/app/api/cron/event-reminders/route';
import { logServerEvent } from '@/lib/server-error-logger';

// ---- Fixtures ---------------------------------------------------------------

const NOW = new Date('2026-06-10T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;

function eventAt(id: string, offsetMs: number, overrides: Partial<EventRow> = {}): EventRow {
  return {
    id,
    title: `Event ${id}`,
    start_time: new Date(NOW.getTime() + offsetMs).toISOString(),
    location: 'Range',
    cancelled_at: null,
    status: 'confirmed',
    team_id: 'T1',
    requires_rsvp: true,
    ...overrides,
  };
}


describe('event-reminders cron route', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    process.env.CRON_SECRET = 'cron-secret-value';
    upserts.length = 0;
    rangeCalls.length = 0;
    sendPushMock.mockReset().mockResolvedValue({ success: true });
    sendEmailMock.mockReset().mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env.CRON_SECRET;
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    currentClient = makeClient({});
    const res = await GET(new NextRequest('http://x/api/cron/event-reminders'));
    expect(res.status).toBe(401);
  });

  it('rejects when CRON_SECRET is unset (fail-closed)', async () => {
    delete process.env.CRON_SECRET;
    currentClient = makeClient({});
    const res = await GET(authed());
    expect(res.status).toBe(401);
  });

  it('hourly windows: the default leads drive the early and late slots', async () => {
    // E1 at +2h  → inside 25h window only
    // E2 at +30m → inside BOTH windows (gets a 24h row AND a 1h row)
    // E3 at +30h → outside both windows
    currentClient = makeClient({
      events: [eventAt('E1', 2 * HOUR), eventAt('E2', 30 * MIN), eventAt('E3', 30 * HOUR)],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'accepted' },
        { event_id: 'E2', player_id: 'P1', status: 'pending' },
        { event_id: 'E3', player_id: 'P1', status: 'accepted' },
      ],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    const res = await GET(authed());
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.inserted24h).toBe(2);
    expect(body.inserted1h).toBe(1);
    expect(body.failed24h).toBe(0);
    expect(body.failed1h).toBe(0);

    const rows24 = upsertsForKind('event_reminder_24h');
    expect(rows24.map((r) => `${r.event_id}:${r.user_id}`).sort()).toEqual(['E1:U1', 'E2:U1']);
    const rows1 = upsertsForKind('event_reminder_1h');
    expect(rows1.map((r) => `${r.event_id}:${r.user_id}`)).toEqual(['E2:U1']);

    // Idempotency contract on the mark.
    for (const u of upserts) {
      expect(u.options).toMatchObject({
        onConflict: 'event_id,user_id,notification_type',
        ignoreDuplicates: true,
      });
    }
  });

  it('honours per-team lead times: two teams, two different schedules', async () => {
    // T1 keeps the defaults (24h / 60min). T2 is set to 3 days / 6 hours.
    // E1 at +30h is OUTSIDE T1's early window but INSIDE T2's.
    // E2 at +5h is INSIDE T2's late window (6h) but not T1's (60min).
    currentClient = makeClient({
      events: [
        eventAt('E1', 30 * HOUR, { team_id: 'T1' }),
        eventAt('E2', 30 * HOUR, { team_id: 'T2' }),
        eventAt('E3', 5 * HOUR, { team_id: 'T2' }),
      ],
      teamSettings: [
        { team_id: 'T1' },
        { team_id: 'T2', event_reminder_early_hours: 72, event_reminder_late_minutes: 360 },
      ],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'accepted' },
        { event_id: 'E2', player_id: 'P1', status: 'accepted' },
        { event_id: 'E3', player_id: 'P1', status: 'accepted' },
      ],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    const res = await GET(authed());
    expect(res.status).toBe(200);

    // E1 (T1, 30h out) must NOT be reminded — T1's early lead is 24h.
    // E2 (T2, 30h out) and E3 (T2, 5h out) both fall inside T2's 72h early lead.
    const rows24 = upsertsForKind('event_reminder_24h');
    expect(rows24.map((r) => r.event_id).sort()).toEqual(['E2', 'E3']);

    // Only E3 is inside a late window: T2's 6h lead. E2 is 30h out.
    const rows1 = upsertsForKind('event_reminder_1h');
    expect(rows1.map((r) => r.event_id)).toEqual(['E3']);
  });

  it('a team with reminders disabled gets nothing, without affecting other teams', async () => {
    currentClient = makeClient({
      events: [
        eventAt('E1', 2 * HOUR, { team_id: 'T1' }),
        eventAt('E2', 2 * HOUR, { team_id: 'T2' }),
      ],
      teamSettings: [
        { team_id: 'T1', event_reminders_enabled: false },
        { team_id: 'T2', event_reminders_enabled: true },
      ],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'accepted' },
        { event_id: 'E2', player_id: 'P2', status: 'accepted' },
      ],
      players: [
        { id: 'P1', user_id: 'U1' },
        { id: 'P2', user_id: 'U2' },
      ],
      users: [
        { id: 'U1', email: 'u1@x.test' },
        { id: 'U2', email: 'u2@x.test' },
      ],
    });

    const res = await GET(authed());
    expect(res.status).toBe(200);

    const all = upserts.flatMap((u) => u.rows);
    expect(all.map((r) => r.event_id)).toEqual(['E2']);
    // Nothing was even attempted for the muted team.
    expect(sendPushMock).toHaveBeenCalledTimes(1);
    expect(sendPushMock).toHaveBeenCalledWith('event_rsvp_reminder', 'U2', expect.anything());
  });

  it('reminder copy describes the team\u2019s real lead, not the slot name', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 60 * HOUR, { team_id: 'T2' })],
      teamSettings: [
        { team_id: 'T2', event_reminder_early_hours: 72, event_reminder_late_minutes: 360 },
      ],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    await GET(authed());

    // A 3-day lead must not be announced as "Tomorrow" just because the slot
    // is still called event_reminder_24h in the database.
    const row = upsertsForKind('event_reminder_24h')[0];
    expect(row?.title).toBe('In 3 days: Event E1');
    expect(row?.title).not.toContain('Tomorrow');

    // The email/push payload carries the same wording.
    expect(sendEmailMock).toHaveBeenCalledWith(
      'event_rsvp_reminder',
      'U1',
      'u1@x.test',
      expect.objectContaining({ reminderWindow: '3 days' }),
    );
  });

  // ── Timezone ────────────────────────────────────────────────────────────
  //
  // NOW is 2026-06-10T12:00:00Z. The cron runs on Vercel, where the process
  // timezone is UTC, so every formatter here used to render in UTC: the
  // day comparison used toDateString() and neither the push message nor the
  // email passed a timeZone. For an Eastern team a 9pm event is already the
  // NEXT DAY in UTC, so the reminder said the wrong day AND the wrong time.

  it('says "Today" for an event that is today in the TEAM zone but tomorrow in UTC', async () => {
    // 2026-06-11T01:00Z === 2026-06-10 21:00 America/New_York.
    // Team-local day: Jun 10 (today). UTC day: Jun 11 (tomorrow).
    currentClient = makeClient({
      events: [eventAt('E1', 13 * HOUR)],
      teamSettings: [{ team_id: 'T1', timezone: 'America/New_York' }],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    await GET(authed());

    const row = upsertsForKind('event_reminder_24h')[0];
    expect(row?.title).toBe('Today: Event E1');
    expect(row?.title).not.toContain('Tomorrow');
  });

  it('renders the message in the team zone, not UTC', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 13 * HOUR)],
      teamSettings: [{ team_id: 'T1', timezone: 'America/New_York' }],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    await GET(authed());

    const row = upsertsForKind('event_reminder_24h')[0];
    // 9:00 PM on Jun 10 local — NOT 1:00 AM on Jun 11, which is what the
    // UTC-rendered string said.
    expect(row?.message).toContain('9:00 PM');
    expect(row?.message).toContain('Jun 10');
    expect(row?.message).not.toContain('1:00 AM');
  });

  it('resolves the zone PER TEAM: one instant, two teams, two different words', async () => {
    // 2026-06-11T04:00Z is Jun 11 00:00 in New York but Jun 10 21:00 in
    // Los Angeles. Same event instant, so only a per-team zone can tell them
    // apart — a single global default cannot produce both answers.
    currentClient = makeClient({
      events: [
        eventAt('E_EAST', 16 * HOUR, { team_id: 'T1' }),
        eventAt('E_WEST', 16 * HOUR, { team_id: 'T2' }),
      ],
      teamSettings: [
        { team_id: 'T1', timezone: 'America/New_York' },
        { team_id: 'T2', timezone: 'America/Los_Angeles' },
      ],
      attendance: [
        { event_id: 'E_EAST', player_id: 'P1', status: 'accepted' },
        { event_id: 'E_WEST', player_id: 'P2', status: 'accepted' },
      ],
      players: [
        { id: 'P1', user_id: 'U1' },
        { id: 'P2', user_id: 'U2' },
      ],
      users: [
        { id: 'U1', email: 'u1@x.test' },
        { id: 'U2', email: 'u2@x.test' },
      ],
    });

    await GET(authed());

    const rows = upsertsForKind('event_reminder_24h');
    const east = rows.find((r) => r.event_id === 'E_EAST');
    const west = rows.find((r) => r.event_id === 'E_WEST');

    expect(east?.title).toBe('Tomorrow: Event E_EAST');
    expect(west?.title).toBe('Today: Event E_WEST');
  });

  it('falls back to the default zone when a team has no timezone set', async () => {
    // Only 5 of 10 production teams have a golf_team_settings row at all, so
    // the absent case is the common one and must not throw or render UTC.
    currentClient = makeClient({
      events: [eventAt('E1', 13 * HOUR)],
      teamSettings: [{ team_id: 'T1' }],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    await GET(authed());

    // DEFAULT_TIMEZONE is America/New_York, so this matches the Eastern case.
    const row = upsertsForKind('event_reminder_24h')[0];
    expect(row?.title).toBe('Today: Event E1');
  });

  it('a failed push send is NOT marked sent (retryable next tick); successes still are', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'accepted' },
        { event_id: 'E1', player_id: 'P2', status: 'accepted' },
      ],
      players: [
        { id: 'P1', user_id: 'U1' },
        { id: 'P2', user_id: 'U2' },
      ],
      users: [
        { id: 'U1', email: 'u1@x.test' },
        { id: 'U2', email: 'u2@x.test' },
      ],
    });
    sendPushMock.mockImplementation((_type: unknown, userId: unknown) =>
      Promise.resolve({ success: userId !== 'U2' }),
    );

    const res = await GET(authed());
    const body = await res.json();
    expect(body.inserted24h).toBe(1);
    expect(body.failed24h).toBe(1);

    const marked = upsertsForKind('event_reminder_24h');
    expect(marked.map((r) => r.user_id)).toEqual(['U1']);
  });

  it('the run summary groups under one Bridge fingerprint per severity, whatever the counts', async () => {
    // Production 2026-10-26/27: "24h sent=9 ... 1h sent=0" and
    // "24h sent=0 ... 1h sent=9" were two incidents (c6641939, 6da1400f).
    // The counts are short numbers the incident-signature normaliser keeps,
    // so every distinct tally minted a new fingerprint.
    const summaryCalls = () =>
      vi
        .mocked(logServerEvent)
        .mock.calls.filter(([, ctx]) => (ctx as { action?: string }).action === 'cron.eventReminders.summary');

    currentClient = makeClient({
      events: [eventAt('E1', 2 * HOUR), eventAt('E2', 30 * MIN)],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'accepted' },
        { event_id: 'E2', player_id: 'P1', status: 'accepted' },
      ],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });
    await GET(authed());

    currentClient = makeClient({
      events: [eventAt('E3', 20 * HOUR)],
      attendance: [{ event_id: 'E3', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });
    await GET(authed());

    const [first, second] = summaryCalls();
    expect(summaryCalls()).toHaveLength(2);
    expect(first?.[0]).not.toBe(second?.[0]);
    expect((first?.[1] as { dbFingerprint?: string } | undefined)?.dbFingerprint).toBe('cron-event-reminders-summary:info');
    expect((second?.[1] as { dbFingerprint?: string } | undefined)?.dbFingerprint).toBe('cron-event-reminders-summary:info');

    // A run with a failure is a different signal and keeps its own key.
    currentClient = makeClient({
      events: [eventAt('E4', 20 * HOUR)],
      attendance: [{ event_id: 'E4', player_id: 'P2', status: 'accepted' }],
      players: [{ id: 'P2', user_id: 'U2' }],
      users: [{ id: 'U2', email: 'u2@x.test' }],
    });
    sendPushMock.mockResolvedValue({ success: false });
    sendEmailMock.mockResolvedValue({ success: false });
    await GET(authed());
    const failed = summaryCalls()[2];
    expect(failed?.[2]).toBe('warning');
    expect((failed?.[1] as { dbFingerprint?: string } | undefined)?.dbFingerprint).toBe('cron-event-reminders-summary:warning');
  });

  it('a REJECTED send (thrown, not {success:false}) is also unmarked — Promise.allSettled path', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });
    sendPushMock.mockRejectedValue(new Error('apns down'));

    const res = await GET(authed());
    const body = await res.json();
    expect(res.status).toBe(200); // one recipient failing must not 500 the tick
    expect(body.inserted24h).toBe(0);
    expect(body.failed24h).toBe(1);
    expect(upserts.flatMap((u) => u.rows)).toHaveLength(0);
  });

  it('a failed EMAIL send also leaves the recipient unmarked', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });
    sendEmailMock.mockResolvedValue({ success: false, error: 'resend 500' });

    const res = await GET(authed());
    const body = await res.json();
    expect(body.inserted24h).toBe(0);
    expect(body.failed24h).toBe(1);
    expect(upserts).toHaveLength(0);
  });

  it('declined attendees are never reminded', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'declined' },
        { event_id: 'E1', player_id: 'P2', status: 'tentative' },
      ],
      players: [
        { id: 'P1', user_id: 'U1' },
        { id: 'P2', user_id: 'U2' },
      ],
      users: [
        { id: 'U1', email: 'u1@x.test' },
        { id: 'U2', email: 'u2@x.test' },
      ],
    });

    await GET(authed());
    const marked = upsertsForKind('event_reminder_24h');
    expect(marked.map((r) => r.user_id)).toEqual(['U2']);
    expect(sendPushMock).not.toHaveBeenCalledWith('event_rsvp_reminder', 'U1', expect.anything());
  });

  it('a player no longer on the active roster is never reminded (calendar audit F6)', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [
        { event_id: 'E1', player_id: 'P1', status: 'accepted' },
        { event_id: 'E1', player_id: 'P2', status: 'accepted' },
        { event_id: 'E1', player_id: 'P3', status: 'pending' },
      ],
      // P2 left the team; P3 is on another team's roster only.
      members: [
        { team_id: 'T1', player_id: 'P1', status: 'active' },
        { team_id: 'T1', player_id: 'P2', status: 'inactive' },
        { team_id: 'T2', player_id: 'P3', status: 'active' },
      ],
      players: [
        { id: 'P1', user_id: 'U1' },
        { id: 'P2', user_id: 'U2' },
        { id: 'P3', user_id: 'U3' },
      ],
      users: [
        { id: 'U1', email: 'u1@x.test' },
        { id: 'U2', email: 'u2@x.test' },
        { id: 'U3', email: 'u3@x.test' },
      ],
    });

    await GET(authed());
    expect(upsertsForKind('event_reminder_24h').map((r) => r.user_id)).toEqual(['U1']);
    expect(sendPushMock).not.toHaveBeenCalledWith('event_rsvp_reminder', 'U2', expect.anything());
    expect(sendPushMock).not.toHaveBeenCalledWith('event_rsvp_reminder', 'U3', expect.anything());
  });

  it('already-reminded (event,user) pairs are skipped BEFORE sending (no duplicate sends across ticks)', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
      existingNotifications: [
        { event_id: 'E1', user_id: 'U1', notification_type: 'event_reminder_24h' },
      ],
    });

    const res = await GET(authed());
    const body = await res.json();
    expect(body.inserted24h).toBe(0);
    expect(sendPushMock).not.toHaveBeenCalled();
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(upserts).toHaveLength(0);
  });

  it('paginates the platform-wide events fetch past the PostgREST 1000-row cap', async () => {
    const COUNT = 1003;
    const events = Array.from({ length: COUNT }, (_, i) =>
      eventAt(`E${String(i).padStart(4, '0')}`, 20 * HOUR),
    );
    currentClient = makeClient({
      events,
      attendance: events.map((e) => ({ event_id: e.id, player_id: 'P1', status: 'accepted' })),
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
    });

    const res = await GET(authed());
    const body = await res.json();
    // Every event past row 1000 still produced a reminder → the fetch paged.
    expect(body.inserted24h).toBe(COUNT);
    const eventPages = rangeCalls.filter((r) => r.table === 'golf_events');
    expect(eventPages.some((r) => r.from === 1000)).toBe(true);
  }, 30_000);

  it('returns 500 and reports when the mark upsert itself fails (sends are at-least-once, never lost-marked)', async () => {
    currentClient = makeClient({
      events: [eventAt('E1', 20 * HOUR)],
      attendance: [{ event_id: 'E1', player_id: 'P1', status: 'accepted' }],
      players: [{ id: 'P1', user_id: 'U1' }],
      users: [{ id: 'U1', email: 'u1@x.test' }],
      upsertError: { message: 'db down' },
    });

    const res = await GET(authed());
    expect(res.status).toBe(500);
  });

  /**
   * A synced CLASS meeting must never generate a reminder.
   *
   * `golf_events` carries one row per class meeting so classes appear on the
   * calendar's "All" lens (class-events.ts explains the two markers). They are
   * one player's personal commitments, not team events, and this cron emails
   * every non-declined attendee of whatever it finds.
   *
   * Its event query selects `id, title, start_time, location, cancelled_at,
   * status, team_id` — no `event_type`, no `description` — so it cannot tell the
   * two apart. The ONLY reason nothing has leaked is a data coincidence:
   * measured 2026-08-17, all 1,427 class events (1,275 of them in the future)
   * carry ZERO `golf_event_attendance` rows, so the recipient set is empty.
   *
   * That is an unenforced invariant holding up a privacy boundary. Anything that
   * starts writing attendance for class rows — an RSVP feature, a backfill, a
   * coach marking a player present — turns "no recipients" into "email every
   * attendee about one student's Organic Chemistry lecture". The filter belongs
   * in the query, not in the luck.
   */
  describe('event reminders — events that do not ask for replies (owner, 2026-10-08)', () => {
    it('sends no reminder for an event with RSVPs off', async () => {
      currentClient = makeClient({
        events: [eventAt('E1', 2 * HOUR), eventAt('E2', 2 * HOUR, { requires_rsvp: false })],
        attendance: [
          { event_id: 'E1', player_id: 'P1', status: 'pending' },
          { event_id: 'E2', player_id: 'P1', status: 'pending' },
        ],
        players: [{ id: 'P1', user_id: 'U1' }],
        users: [{ id: 'U1', email: 'u1@x.test' }],
      });

      const res = await GET(authed());
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.inserted24h).toBe(1);
    });
  });

  describe('event reminders — synced class meetings', () => {
    it('sends no reminder for a class event, even with an eligible attendee', async () => {
      currentClient = makeClient({
        events: [
          eventAt('E1', 2 * HOUR),
          eventAt('CLASS1', 2 * HOUR, { event_type: 'class', title: 'CHEM 241' }),
        ],
        attendance: [
          { event_id: 'E1', player_id: 'P1', status: 'accepted' },
          // The row that does not exist in production today, and is the only
          // thing standing between this cron and a leaked timetable.
          { event_id: 'CLASS1', player_id: 'P1', status: 'accepted' },
        ],
        players: [{ id: 'P1', user_id: 'U1' }],
        users: [{ id: 'U1', email: 'u1@x.test' }],
      });

      const res = await GET(authed());
      const body = await res.json();
      expect(res.status).toBe(200);
      // The real team event still reminds; only the class is dropped.
      // +2h lands in the 24h slot, not the 1h one.
      expect(body.inserted24h).toBe(1);
    });

    it('still reminds for ordinary team events of every other type', async () => {
      currentClient = makeClient({
        events: [
          eventAt('E1', 2 * HOUR, { event_type: 'practice' }),
          eventAt('E2', 2 * HOUR, { event_type: 'tournament' }),
          eventAt('E3', 2 * HOUR, { event_type: null }),
        ],
        attendance: [
          { event_id: 'E1', player_id: 'P1', status: 'accepted' },
          { event_id: 'E2', player_id: 'P1', status: 'accepted' },
          { event_id: 'E3', player_id: 'P1', status: 'accepted' },
        ],
        players: [{ id: 'P1', user_id: 'U1' }],
        users: [{ id: 'U1', email: 'u1@x.test' }],
      });

      const res = await GET(authed());
      const body = await res.json();
      expect(body.inserted24h).toBe(3);
    });
  });

  describe('reminders of events that are over (messages-31)', () => {
    const run = async (events: EventRow[]) => {
      updates.length = 0;
      currentClient = makeClient({ events }) as unknown as typeof currentClient;
      const res = await GET(authed());
      return { body: await res.json(), marked: updates.filter((u) => u.table === 'golf_calendar_notifications') };
    };

    it('marks them read, both kinds, unread ones only', async () => {
      const { body, marked } = await run([eventAt('OVER', -3 * HOUR, { end_time: new Date(Date.now() - HOUR).toISOString() })]);
      expect(body.endedEventsCleared).toBe(1);
      expect(marked).toHaveLength(1);
      expect(Object.keys(marked[0]!.values)).toEqual(['read_at']);
      expect(marked[0]!.calls.map((c) => c.args)).toEqual([
        ['event_id', ['OVER']],
        ['notification_type', ['event_reminder_24h', 'event_reminder_1h']],
        ['read_at', null],
      ]);
    });

    it('leaves an event that is still on, and one that ended days ago, alone', async () => {
      const { body, marked } = await run([
        eventAt('ON', -3 * HOUR, { end_time: new Date(Date.now() + HOUR).toISOString() }),
        eventAt('NO_END', -2 * HOUR, { end_time: null }),
        eventAt('OLD', -5 * 24 * HOUR, { end_time: new Date(Date.now() - 4 * 24 * HOUR).toISOString() }),
      ]);
      expect(body.endedEventsCleared).toBe(0);
      expect(marked).toEqual([]);
    });
  });

  function authed(): NextRequest {
    return new NextRequest('http://x/api/cron/event-reminders', {
      headers: { authorization: 'Bearer cron-secret-value' },
    });
  }

  function upsertsForKind(kind: string): Array<Record<string, unknown>> {
    return upserts
      .flatMap((u) => u.rows)
      .filter((r) => r.notification_type === kind);
  }
});
