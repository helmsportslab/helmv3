/**
 * The nightly job that marks an event's reminders read once the event has ended. It only ever sets `read_at`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeSupabase } from '@/test/fixtures/fake-supabase';

const world = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => world.client }));
vi.mock('@/lib/admin/job-log', () => ({ recordJobRun: (_job: string, fn: () => unknown) => fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerException: vi.fn(async () => {}), logServerError: vi.fn(async () => {}) }));

import { GET } from '../route';

const NOW = new Date('2026-12-23T06:00:00Z');
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
const event = (id: string, start: number, end: number | null, all_day = false) => ({ id, start_time: at(start), end_time: end === null ? null : at(end), all_day });
const note = (id: string, event_id: string, notification_type = 'event_reminder_24h', read_at: string | null = null) => ({ id, event_id, notification_type, read_at });

let tables: Record<string, Array<Record<string, unknown>>>;
const run = (secret = 'test-secret') => GET(new NextRequest('https://app.test/api/cron/event-reminder-read', { headers: { authorization: `Bearer ${secret}` } }));
const readIds = () => tables.golf_calendar_notifications!.filter((r) => r.read_at).map((r) => r.id).sort();

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubEnv('CRON_SECRET', 'test-secret');
  tables = {
    golf_events: [
      event('over', -5, -3),
      event('soon', 2, 4),
      event('on-now', -1, 1),
      event('no-end-old', -30, null),
      event('no-end-recent', -2, null),
      event('all-day-yesterday', -30, null, true),
      event('all-day-today', -6, null, true),
    ],
    golf_calendar_notifications: [
      note('a', 'over'),
      note('b', 'over', 'event_reminder_1h'),
      note('c', 'soon'),
      note('d', 'on-now', 'event_reminder_manual'),
      note('e', 'no-end-old', 'rsvp_reminder'),
      note('f', 'no-end-recent'),
      note('g', 'all-day-yesterday'),
      note('h', 'all-day-today'),
      note('i', 'over', 'event_cancelled'),
      note('j', 'over', 'message'),
      note('k', 'gone'),
    ],
  };
  world.client = createFakeSupabase({ tables });
});

afterEach(() => vi.useRealTimers());

describe('GET /api/cron/event-reminder-read', () => {
  it('refuses a caller without the cron secret and touches nothing', async () => {
    const res = await run('wrong');
    expect(res.status).toBe(401);
    expect(readIds()).toEqual([]);
  });

  it('marks read the reminders of events that have ended, and no other rows', async () => {
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ marked: 4 });
    expect(readIds()).toEqual(['a', 'b', 'e', 'g']);
  });

  it('a second run finds nothing left to do', async () => {
    await run();
    expect(await (await run()).json()).toMatchObject({ marked: 0 });
  });

  it('reads past one page of reminders', async () => {
    tables.golf_calendar_notifications = Array.from({ length: 1203 }, (_, i) => note(`n${String(i).padStart(5, '0')}`, i % 2 ? 'over' : 'soon'));
    world.client = createFakeSupabase({ tables });
    expect(await (await run()).json()).toMatchObject({ marked: 601 });
  });
});
