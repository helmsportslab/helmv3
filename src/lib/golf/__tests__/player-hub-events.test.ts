import { describe, expect, it } from 'vitest';
import type { Json } from '@/lib/types/database';
import { hubEventsSince, parsePlayerHubEvents, readPlayerHubEvents } from '../player-hub-events';

const row = (over: Record<string, Json> = {}): Json => ({
  id: 'e1',
  event_id: 'e1',
  title: 'Team dinner',
  event_type: 'meeting',
  start_time: '2026-10-04T18:00:00+00:00',
  end_time: null,
  location: 'Carolina Inn',
  is_mandatory: false,
  rsvp_status: 'pending',
  going_count: 4,
  maybe_count: 1,
  ...over,
});

describe('parsePlayerHubEvents (get_player_hub_events returns Json)', () => {
  it('reads the documented array', () => {
    const out = parsePlayerHubEvents([row()]);
    expect(out).toEqual({
      ok: true,
      rows: [
        {
          id: 'e1',
          event_id: 'e1',
          title: 'Team dinner',
          event_type: 'meeting',
          start_time: '2026-10-04T18:00:00+00:00',
          end_time: null,
          location: 'Carolina Inn',
          is_mandatory: false,
          rsvp_status: 'pending',
          going_count: 4,
          maybe_count: 1,
        },
      ],
    });
  });

  it('null data and an empty array are no events', () => {
    expect(parsePlayerHubEvents(null)).toEqual({ ok: true, rows: [] });
    expect(parsePlayerHubEvents([])).toEqual({ ok: true, rows: [] });
  });

  it('keeps an uninvited event (no attendance row) as null', () => {
    const out = parsePlayerHubEvents([row({ rsvp_status: null })]);
    expect(out.ok && out.rows[0]!.rsvp_status).toBeNull();
  });

  it('maps the CHECK constraint synonyms, and never turns an invitation into "not invited"', () => {
    const statuses = ['attending', 'not_attending', 'maybe', 'excused', 'unexcused', 'declined'];
    const out = parsePlayerHubEvents(statuses.map((s, i) => row({ id: `e${i}`, rsvp_status: s })));
    expect(out.ok && out.rows.map((r) => r.rsvp_status)).toEqual(['accepted', 'declined', 'tentative', 'pending', 'pending', 'declined']);
  });

  it('reads missing counts as zero', () => {
    const out = parsePlayerHubEvents([row({ going_count: null, maybe_count: null })]);
    expect(out.ok && [out.rows[0]!.going_count, out.rows[0]!.maybe_count]).toEqual([0, 0]);
  });

  it('refuses anything that is not the documented shape, so the caller fails the read', () => {
    expect(parsePlayerHubEvents({ events: [] }).ok).toBe(false);
    expect(parsePlayerHubEvents('[]').ok).toBe(false);
    expect(parsePlayerHubEvents([42]).ok).toBe(false);
    expect(parsePlayerHubEvents([row({ start_time: null })]).ok).toBe(false);
    expect(parsePlayerHubEvents([row({ going_count: 'four' })]).ok).toBe(false);
  });
});

describe('hubEventsSince (how far back the hub reads)', () => {
  it('still reaches an all-day event at the end of its own day in the zone furthest behind', () => {
    // 14 October, stored at 00:00 UTC; 11:59 PM that day in Hawaii is 09:59 UTC on the 15th.
    const since = hubEventsSince(Date.parse('2026-10-15T09:59:00Z'));
    expect(Date.parse(since)).toBeLessThanOrEqual(Date.parse('2026-10-14T00:00:00Z'));
  });
});

describe('readPlayerHubEvents: events that are over never cost a coming one its place', () => {
  const nowMs = Date.parse('2026-10-16T00:30:00Z');
  const at = (hours: number, over: Record<string, Json> = {}) => {
    const id = `${over.event_type === 'class' ? 'c' : 'e'}${hours}`;
    return { id, event_id: id, start_time: new Date(nowMs + hours * 3600_000).toISOString(), ...over };
  };

  /** Answers as the database function does: from `p_since`, team events first, twenty at most, in time order. */
  function serve(events: ReturnType<typeof at>[], failOn?: number) {
    const since: string[] = [];
    const rpc = async (_name: string, args: { p_since: string }) => {
      since.push(args.p_since);
      if (since.length === failOn) return { data: null, error: { message: 'statement timeout' } };
      const isClass = (e: Record<string, Json>) => Number(e.event_type === 'class');
      const byStart = (a: { start_time: string }, b: { start_time: string }) => Date.parse(a.start_time) - Date.parse(b.start_time);
      const listed = events
        .filter((e) => Date.parse(e.start_time) >= Date.parse(args.p_since))
        .sort((a, b) => isClass(a) - isClass(b) || byStart(a, b))
        .slice(0, 20)
        .sort(byStart);
      return { data: listed.map((e) => row(e)), error: null };
    };
    const client = { rpc } as unknown as Parameters<typeof readPlayerHubEvents>[0];
    return { since, read: () => readPlayerHubEvents(client, { teamId: 't1', playerId: 'p1', nowMs }) };
  }
  const twentyComing = Array.from({ length: 20 }, (_, i) => at(24 * (i + 1)));

  it('keeps all twenty coming events beside one that ended yesterday', async () => {
    const hub = serve([at(-36), ...twentyComing]);
    const out = await hub.read();
    expect(out.ok && out.rows.map((e) => e.id)).toEqual(['e-36', ...twentyComing.map((e) => e.id)]);
    expect(hub.since).toHaveLength(2);
  });

  it('asks once when the list is not full, when nothing on it has started, or when classes fill the rest', async () => {
    for (const events of [
      [at(-36), ...twentyComing.slice(0, 18)],
      twentyComing,
      [at(-36), ...twentyComing.slice(0, 5), ...Array.from({ length: 30 }, (_, i) => at(i + 1, { event_type: 'class' }))],
    ]) {
      const hub = serve(events);
      expect((await hub.read()).ok).toBe(true);
      expect(hub.since).toHaveLength(1);
    }
  });

  it('a failed read of either is a failed read, not a shorter list', async () => {
    for (const failOn of [1, 2]) {
      expect(await serve([at(-36), ...twentyComing], failOn).read()).toEqual({ ok: false, error: { message: 'statement timeout' } });
    }
  });
});
