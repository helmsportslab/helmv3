import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** A read's open window ends on the team's today, not on the UTC day, which is tomorrow each US evening (new-utc-day). */
const zoneSpy = vi.hoisted(() => vi.fn(async () => 'America/New_York'));
vi.mock('../season-figures', () => ({ loadPlayerTeamZone: zoneSpy, loadPlayerSeasonSg: vi.fn() }));

const { readWindowRounds } = await import('../coachhelm-dive');

function client() {
  const bounds: Record<string, string> = {};
  const node: Record<string, unknown> = {};
  const self = () => node;
  Object.assign(node, {
    select: self, eq: self, in: self, order: self, limit: self, not: self, is: self, or: self, neq: self,
    gte: (_c: string, v: string) => ((bounds.from = v), node),
    lte: (_c: string, v: string) => ((bounds.to = v), node),
    then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(resolve),
  });
  return { sb: { from: self } as never, bounds };
}

beforeEach(() => {
  zoneSpy.mockClear();
  vi.useFakeTimers({ now: new Date('2026-10-04T01:30:00Z'), toFake: ['Date'] });
});
afterEach(() => void vi.useRealTimers());

it('at 9:30 PM the last 30 days end today', async () => {
  const { sb, bounds } = client();
  await readWindowRounds(sb, 'p1', { window_days: 30 } as never);
  expect(bounds).toEqual({ from: '2026-09-03', to: '2026-10-03' });
});

it('a read with no window asks for no time zone', async () => {
  const { sb } = client();
  expect(await readWindowRounds(sb, 'p1', { window_basis: 'lifetime', window_days: 400 } as never)).toEqual([]);
  expect(zoneSpy).not.toHaveBeenCalled();
});
