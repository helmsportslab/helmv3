/** A player's form on the pick list (QUAL-C23): the rounds the roster's average reads, and this qualifier's courses. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rounds: [] as unknown[], roundsError: false, courses: { data: [] as unknown[] | null, error: null as unknown }, log: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: h.log }));
vi.mock('../season', async (orig) => ({
  ...(await orig<typeof import('../season')>()),
  loadSeasonRounds: vi.fn(async () => ({ rounds: h.rounds, error: h.roundsError })),
  loadTeamZone: vi.fn(async () => 'America/New_York'),
}));

import { formText } from '../../screens/qualifiers/model';
import { formOf, loadQualifierForms } from '../qualifier-form';
import type { ChRound } from '../season';

let n = 0;
const round = (date: string, total: number, o: Partial<ChRound> = {}): ChRound =>
  ({ id: `r${++n}`, player_id: 'p1', course_id: null, course_name: 'Home Club', round_date: date, round_type: 'qualifier', total_score: total, score_to_par: total - 72, holes_played: 18, ...o }) as ChRound;
const START = '2026-08-01';
const sb = { from: () => { const q: Record<string, unknown> = {}; for (const m of ['select', 'eq']) q[m] = () => q; q.order = async () => h.courses; return q; } } as never;

beforeEach(() => {
  h.rounds = [];
  h.roundsError = false;
  h.courses = { data: [], error: null };
  h.log.mockClear();
});

describe('formOf', () => {
  it('the newest three totals, the season’s average, and the average at each course', () => {
    const rounds = [
      round('2026-10-03', 74),
      round('2026-09-20', 71, { course_id: 'C1', course_name: 'Finley' }),
      round('2026-09-01', 78),
      round('2026-08-10', 76),
      round('2026-04-01', 80, { course_name: 'finley gc' }),
    ];
    const f = formOf(rounds, [{ id: 'c1', name: 'Finley GC' }, { id: null, name: 'Pine Lake' }], START);
    expect(f.last).toEqual([74, 71, 78]);
    expect(f.avg).toBeCloseTo(74.75);
    expect(f.avgRounds).toBe(4);
    // By the library id, or by the name when a round has none; every season counts at a course.
    expect(f.courses).toEqual([{ name: 'Finley GC', avg: 75.5, rounds: 2 }, { name: 'Pine Lake', avg: null, rounds: 0 }]);
    expect(formText(f)).toBe('Last 3: 74, 71, 78 · Season average 74.8 · Finley GC: 75.5 over 2 rounds');
  });

  it('leaves out practice and rounds that aren’t 18 holes', () => {
    const f = formOf([round('2026-10-03', 65, { round_type: 'practice' }), round('2026-10-02', 37, { holes_played: 9 }), round('2026-10-01', 73)], [], START);
    expect(f.last).toEqual([73]);
    expect(formText(f)).toBe('Last round: 73 · Season average 73.0');
  });

  it('says so with no rounds, none this season, or none at the one course', () => {
    expect(formText(formOf([], [], START))).toBe('No 18-hole rounds in yet');
    expect(formText(formOf([round('2026-05-01', 75)], [{ id: null, name: 'Finley GC' }], START))).toBe('Last round: 75 · No rounds this season · No rounds at Finley GC');
  });
});

describe('loadQualifierForms', () => {
  const input = { teamId: 't1', qualifierId: 'q1', courseName: 'Finley GC', playerIds: ['p1', 'p2'] };

  it('a failed read of the rounds is an error, never "no rounds"', async () => {
    h.roundsError = true;
    expect(await loadQualifierForms(sb, input)).toEqual({ forms: new Map(), error: true });
  });

  it('gives every player a form, and falls back to the course named on the qualifier', async () => {
    h.rounds = [round('2026-10-03', 74, { course_name: 'Finley GC' })];
    const { forms } = await loadQualifierForms(sb, input);
    expect(forms.get('p1')!.courses).toEqual([{ name: 'Finley GC', avg: 74, rounds: 1 }]);
    expect(forms.get('p2')!.last).toEqual([]);
  });

  it('without the courses the rest still shows, and the failure is logged', async () => {
    h.rounds = [round('2026-10-03', 74)];
    h.courses = { data: null, error: new Error('down') };
    const { forms, error } = await loadQualifierForms(sb, input);
    expect(error).toBe(false);
    expect(forms.get('p1')).toMatchObject({ last: [74], courses: [] });
    expect(h.log).toHaveBeenCalledTimes(1);
  });
});
