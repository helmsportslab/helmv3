import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** HOME-C16: Coach Home's class line is read on the server with the page, and never holds the page up or breaks it. */
const chLogServer = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer }));

import { classLineInTime, loadHomeClassLine, type ChHomeClassLine } from '../home-class-line';

const today = Promise.resolve('2026-10-26');
const payload = (term: unknown) => ({
  on: '2026-10-26',
  team_time_zone: 'America/New_York',
  class_time_zone: 'America/New_York',
  term,
  next_term: null,
  players: [{ player_id: 'p1', first_name: 'Ada', last_name: 'Test', tracked: false, blocks: [] }],
});
const fake = (rpc: { data: unknown; error: unknown }, classes: { data: unknown; error: unknown } = { data: [], error: null }, terms: { data: unknown; error: unknown } = { data: [], error: null }) => ({
  rpc: async () => rpc,
  from: () => ({ select: () => ({ in: () => ({ limit: async () => classes }), eq: () => ({ order: async () => terms }) }) }),
});

beforeEach(() => chLogServer.mockClear());
afterEach(() => vi.useRealTimers());

describe('loadHomeClassLine', () => {
  it('brings who has added classes when no term covers today', async () => {
    const got = await loadHomeClassLine(fake({ data: payload(null), error: null }, { data: [{ player_id: 'p1', semester: 'Fall 2026' }], error: null }), 't1', today);
    expect(got?.day.players).toHaveLength(1);
    expect(got?.coverage).toEqual({ players: 1, label: 'Fall 2026', inLabel: 1 });
    expect(got?.now).toBe(got?.day.fetchedAt);
  });

  it('answers null and logs a failed read, and answers null quietly when class status is not there', async () => {
    expect(await loadHomeClassLine(fake({ data: null, error: { code: '57014', message: 'timeout' } }), 't1', today)).toBeNull();
    expect(chLogServer).toHaveBeenCalledWith('home', 'class line', expect.objectContaining({ code: '57014' }));
    chLogServer.mockClear();
    expect(await loadHomeClassLine(fake({ data: null, error: { code: 'PGRST202' } }), 't1', today)).toBeNull();
    expect(chLogServer).not.toHaveBeenCalled();
  });

  it('keeps the class day when only the count of schedules fails', async () => {
    const got = await loadHomeClassLine(fake({ data: payload(null), error: null }, { data: null, error: { code: '57014' } }), 't1', today);
    expect(got).toMatchObject({ coverage: null });
    expect(chLogServer).toHaveBeenCalledWith('home', 'class schedules', expect.anything());
  });

  it('asks for no term when the saved ones can’t be read, and logs it', async () => {
    const got = await loadHomeClassLine(fake({ data: payload(null), error: null }, { data: [{ player_id: 'p1', semester: 'Fall 2026' }], error: null }, { data: null, error: { message: 'boom' } }), 't1', today);
    expect(got?.coverage).toEqual({ players: 1, label: null, inLabel: 0 });
    expect(chLogServer).toHaveBeenCalledWith('home', 'class terms', expect.anything());
  });
});

describe('classLineInTime', () => {
  const line = { now: 1 } as ChHomeClassLine;
  it('gives the line when it is in, and null when it is later than the grace', async () => {
    expect(await classLineInTime(Promise.resolve(line))).toBe(line);
    vi.useFakeTimers();
    const slow = classLineInTime(new Promise(() => undefined), 150);
    await vi.advanceTimersByTimeAsync(150);
    expect(await slow).toBeNull();
  });
});
