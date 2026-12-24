import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { logServerErrorMock } = vi.hoisted(() => ({ logServerErrorMock: vi.fn(async () => undefined) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: logServerErrorMock }));

import { attachMatchingDrills, DRILL_METRIC_FOR } from '../attach-drills';

type Drill = { id: string; slug: string; impacts_metric_id: string };
type Attachment = { insight_id: string; drill_id: string; rank: number };

const LIBRARY: Drill[] = [
  { id: 'gate', slug: 'putt_gate_6ft', impacts_metric_id: 'putts_made_5_10ft_pct' },
  { id: 'wood', slug: 'tee_3wood', impacts_metric_id: 'sg_ott' },
  { id: 'gates', slug: 'tee_gates', impacts_metric_id: 'sg_ott' },
  { id: 'tempo', slug: 'tee_tempo', impacts_metric_id: 'sg_ott' },
  { id: 'wind', slug: 'tee_wind', impacts_metric_id: 'sg_ott' },
];

function library(attached: Attachment[] = [], failOn?: string) {
  const table = (name: string) => {
    const where: Array<[string, unknown]> = [];
    const rows = () =>
      (name === 'golf_drills' ? LIBRARY : attached).filter((row) =>
        where.every(([col, val]) => (row as unknown as Record<string, unknown>)[col] === val));
    const chain = {
      select: () => chain,
      eq: (col: string, val: unknown) => { where.push([col, val]); return chain; },
      order: () => chain,
      limit: async (n: number) =>
        name === failOn ? { data: null, error: { message: 'db down' } } : { data: rows().slice(0, n), error: null },
      upsert: async (added: Attachment[]) => { attached.push(...added); return { error: null }; },
    };
    return chain;
  };
  return { client: { from: table } as never, attached };
}

beforeEach(() => logServerErrorMock.mockClear());

describe('attachMatchingDrills (CH-C33)', () => {
  it('saving a putting read with a matching drill in the library leaves one drill on it', async () => {
    const db = library();
    await attachMatchingDrills(db.client, 'read-1', { metric: 'putts_made_5_10ft_pct' });
    expect(db.attached).toEqual([{ insight_id: 'read-1', drill_id: 'gate', rank: 1 }]);
  });

  it('a read with its own number uses the library number for the same skill, three at most', async () => {
    const db = library();
    await attachMatchingDrills(db.client, 'read-1', { metric: 'driver_sg_per_shot' });
    expect(db.attached.map((a) => a.drill_id)).toEqual(['wood', 'gates', 'tempo']);
  });

  it('a read no drill practises gets none', async () => {
    const db = library();
    await attachMatchingDrills(db.client, 'read-1', { metric: 'closing_hole_delta' });
    expect(db.attached).toEqual([]);
  });

  it('a row that only describes the scoring gets none', async () => {
    const db = library();
    await attachMatchingDrills(db.client, 'read-1', { metric: 'putts_made_5_10ft_pct', feed_exempt: true });
    expect(db.attached).toEqual([]);
  });

  it('a read that already has a drill keeps it as it is', async () => {
    const own = { insight_id: 'read-1', drill_id: 'own-pick', rank: 0 };
    const db = library([own]);
    await attachMatchingDrills(db.client, 'read-1', { metric: 'putts_made_5_10ft_pct' });
    expect(db.attached).toEqual([own]);
  });

  it.each(['golf_drills', 'golf_insight_drill_attachments'])('a failed read of %s is logged and never fails the save', async (name) => {
    const db = library([], name);
    await expect(attachMatchingDrills(db.client, 'read-1', { metric: 'sg_ott' })).resolves.toBeUndefined();
    expect(db.attached).toEqual([]);
    expect(logServerErrorMock).toHaveBeenCalledTimes(1);
  });

  it('the repair script matches drills the same way', () => {
    const sql = readFileSync(join(process.cwd(), 'scripts/coachhelm/attach-drills-to-open-reads.sql'), 'utf8');
    const pairs = [...sql.matchAll(/^\s+\('(\w+)', '(\w+)'\)/gm)].map((m) => [m[1], m[2]]);
    expect(Object.fromEntries(pairs)).toEqual(DRILL_METRIC_FOR);
  });
});
