import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));

import { STANDING_ID_BY_CHAT_ID } from '@/lib/coachhelm/v3/chat/benchmark-reads';
import { CATALOGUE_ID, metricIdOf, STATS_SLUG_ID } from '@/lib/coachhelm/v3/chat/readers';
import { computeStat, type StatSpec } from '@/lib/coachhelm/v3/chat/work-out/compute';
import { METRIC_IDS } from '@/lib/coachhelm/v3/metrics/registry';
import type { ChRound } from '../season';
import { holeSplits, splitByType, type ChHoleRow } from '../stats-figures';
import { STATS_ROW_METRIC } from '../stats-player';

// Owner package, 11 Dec 2026: the splits Ask reads come from the Stats loader, with their counts; and every Stats row has one metric id.

const hole = (round_id: string, hole_number: number, par: number, score: number, gir?: boolean): ChHoleRow => ({ round_id, hole_number, par, score, ...(gir === undefined ? {} : { gir }) });

describe('hole conversions over the window', () => {
  it('birdie conversion is birdie or better on greens hit; par or better over every hole; bounce-back is a birdie on the hole after a bogey or worse', () => {
    const got = holeSplits([
      hole('a', 1, 4, 3, true), // birdie on a green hit
      hole('a', 2, 4, 4, true), // par on a green hit
      hole('a', 3, 4, 5, false), // bogey
      hole('a', 4, 4, 3, false), // birdie after a bogey: a bounce-back (green missed, so not in birdie conversion)
      hole('a', 5, 3, 5), // double, last hole of the round here: no next hole, no chance
      hole('b', 1, 5, 6), // bogey in another round; its hole 2 is not scored
    ]);
    expect(got.birdieConversion).toEqual({ made: 1, of: 2 });
    expect(got.parOrBetter).toEqual({ made: 3, of: 6 });
    expect(got.bounceBack).toEqual({ made: 1, of: 1 });
    expect(got.rounds).toBe(2);
  });
});

describe('a stat Ask counts for the whole roster is the one the Stats page has for a player', () => {
  // One card, hole by hole, with no gap: what the calculator is handed (`previous_to_par`, `to_par`, `green_hit`) against the same holes here.
  const scores: Array<[par: number, score: number, gir: boolean]> = [[4, 5, false], [4, 3, true], [3, 3, true], [5, 7, false], [4, 4, true], [4, 6, false], [3, 2, true], [5, 4, true], [4, 5, false]];
  const rows = scores.map(([par, score, gir], i) => ({ round_id: 'a', player_id: 'p', hole: i + 1, par, to_par: score - par, previous_to_par: i === 0 ? null : scores[i - 1]![1] - scores[i - 1]![0], green_hit: gir }));
  const page = holeSplits(scores.map(([par, score, gir], i) => hole('a', i + 1, par, score, gir)));
  const count = (s: Pick<StatSpec, 'where' | 'made'>) => {
    const got = computeStat({ of: 'holes', measure: 'rate', per_18: false, by: [], ...s }, rows, rows);
    if ('error' in got) throw new Error(got.error);
    return { made: got.overall.made, of: got.overall.n };
  };

  it('bounce-back and birdie conversion, as the tool tells the model to count them', () => {
    expect(count({ where: [{ field: 'previous_to_par', op: 'gte', value: 1 }], made: [{ field: 'to_par', op: 'lte', value: -1 }] })).toEqual(page.bounceBack);
    expect(count({ where: [{ field: 'green_hit', op: 'eq', value: true }], made: [{ field: 'to_par', op: 'lte', value: -1 }] })).toEqual(page.birdieConversion);
    expect(page.bounceBack.of).toBeGreaterThan(0);
  });
});

const r = (id: string, type: string | null, score: number, holes = 18): ChRound =>
  ({ id, player_id: 'p', course_name: 'Finley GC', tees_played: null, round_date: '2026-09-01', round_type: type, total_score: score, score_to_par: score - (holes === 9 ? 36 : 72), front_nine: null, back_nine: null, holes_played: holes, total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null, strokes_gained_total: null, strokes_gained_tee: null, strokes_gained_approach: null, strokes_gained_around_green: null, strokes_gained_putting: null }) as ChRound;

describe('the window by round type', () => {
  it('sets tournament, qualifier and practice side by side, practice included; a round with no type is in none; a nine counts half', () => {
    const got = splitByType([r('t1', 'tournament', 72), r('t2', 'tournament', 38, 9), r('p1', 'practice', 70), r('x', null, 90)], new Map());
    expect(got.map((s) => s.type)).toEqual(['tournament', 'practice']);
    expect(got[0]).toMatchObject({ rounds: 2, avg: (72 + 76 * 0.5) / 1.5 });
    expect(got[1]).toMatchObject({ rounds: 1, avg: 70, sg: null, sgRounds: 0 });
  });
});

describe('one metric id per stat', () => {
  it('every Stats row maps to a registry id, or to an Ask id that stands for that registry id, or to an allowlisted slug', () => {
    for (const [label, registryId] of Object.entries(STATS_ROW_METRIC)) {
      const askId = metricIdOf(label);
      if (registryId) {
        expect(METRIC_IDS, `${label}: ${registryId}`).toContain(registryId);
        // Ask keeps its own name where goals, visuals and the standards read already key on it; that name must stand for the same metric.
        expect(askId === registryId || STANDING_ID_BY_CHAT_ID(askId) === registryId, `${label}: ${askId} is not ${registryId}`).toBe(true);
      } else {
        // No registry id: Ask's own catalogue id, or a slug allowlisted by name. Never a slug made up from the label.
        expect([...Object.values(CATALOGUE_ID), ...Object.values(STATS_SLUG_ID)], `${label}: ${askId}`).toContain(askId);
      }
    }
  });
});
