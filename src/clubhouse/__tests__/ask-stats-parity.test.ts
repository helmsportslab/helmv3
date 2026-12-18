import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { DISTANCE_BANDS, SHORT_BANDS, distanceReportOf } from '@/lib/coachhelm/v3/chat/distance-report';
import { calculateStatsFromShots } from '@/lib/utils/golf-stats-calculator-shots';
import { APPROACH_ROWS } from '../screens/stats/GameMore';
import { GOLDEN_ROUND_INFOS, g1HoleInfos, g1RawShots, g2HoleInfos } from './stats-golden.fixtures';

const stats = () => calculateStatsFromShots(g1RawShots(), [...g1HoleInfos({ stored: true }), ...g2HoleInfos()], [...GOLDEN_ROUND_INFOS]);

describe('Ask quotes the Stats screen’s own table', () => {
  it('its four approach bands are the first four rows of the screen’s, on the same keys and with the same labels', () => {
    expect(DISTANCE_BANDS.map((b) => [b.bucket, b.eff, b.prox])).toEqual(APPROACH_ROWS.slice(0, 4).map(([, key, eff, prox]) => [key, `approach${eff}`, `approach${prox}`]));
    // The screen writes the first as "50–75" and the rest without the ">": Ask's labels add it, and nothing else differs.
    expect(DISTANCE_BANDS.map((b) => b.label.replace('>', ''))).toEqual(APPROACH_ROWS.slice(0, 4).map(([label]) => label));
  });

  it('every figure it states is the figure the screen prints, for every cell of the golden rounds', () => {
    const s = stats();
    const report = distanceReportOf(s);
    for (const [i, row] of report.rows.entries()) {
      const [, , eff, prox] = APPROACH_ROWS[i]!;
      const shown = (s as unknown as Record<string, { fairway: number | null; rough: number | null; sand: number | null }>)[`approach${eff}`]!;
      for (const lie of ['fairway', 'rough', 'sand'] as const) expect(row.strokes[lie].value).toBe(shown[lie]);
      expect(row.proximity_green_hit.value).toBe((s as unknown as Record<string, number | null>)[`approach${prox}`] ?? null);
    }
    for (const row of report.short_game) {
      const key = SHORT_BANDS.find((b) => b.label === row.band)!.bucket;
      for (const lie of ['fairway', 'rough', 'sand'] as const) expect(row.strokes[lie].value).toBe(s.atgEffByDistanceLie[key]![lie]);
    }
  });
});
