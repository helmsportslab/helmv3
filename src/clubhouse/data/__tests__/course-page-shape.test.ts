import { describe, expect, it } from 'vitest';
import { toCourseHistory, type ChCourseListRow } from '../course-page-shape';
import type { ChPlayHole } from '../stats-extra';

let seq = 0;
const row = (total: number, over: Partial<ChCourseListRow> = {}): ChCourseListRow => ({
  id: `r${String(seq++).padStart(3, '0')}`,
  course_id: null,
  course_name: 'Finley GC',
  course_city: 'Chapel Hill',
  course_state: 'NC',
  tee_id: null,
  tees_played: 'Blue',
  round_date: '2026-09-15',
  round_type: 'practice',
  holes_played: 18,
  total_score: total,
  score_to_par: total - 72,
  front_nine: Math.floor(total / 2),
  back_nine: Math.ceil(total / 2),
  total_putts: 30,
  total_gir: null,
  total_gir_possible: null,
  total_fairways_hit: null,
  total_fairways: null,
  notes: null,
  ...over,
});
const card = (total: number): ChPlayHole[] => Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, score: 4 + (i < total - 72 ? 1 : 0), putts: 2, gir: null, fairway: null }));
const base = { library: null, coachNote: null, window: 'all' as const, seasonStart: '2026-08-01', who: null };

describe('toCourseHistory (P-7 4.2)', () => {
  const list = [row(76, { round_date: '2026-10-03', notes: 'Commit on the 7 tee' }), row(70, { round_date: '2026-03-14', tees_played: 'White' }), row(74, { round_date: '2025-09-20' }), row(80, { course_name: 'Marsh' })];

  it('does not double the word tees (R-2)', () => {
    const only = [row(76, { tees_played: 'Jeff Roope Invite Tees', notes: 'n' })];
    const res = toCourseHistory({ ...base, rawKey: 'n-finley%20gc', list: only, holes: new Map() });
    const h = res.kind === 'ok' ? res.data : null!;
    expect(h.hero.place).toBe('Chapel Hill, NC · Jeff Roope Invite Tees');
    expect(h.lastTime?.line).toContain('Jeff Roope Invite Tees · ');
    expect(h.lastTime?.line).not.toMatch(/tees tees/i);
  });

  it('keeps the All time and This season choice on both pages, so a season page has its way back', () => {
    const season = [row(76, { round_date: '2026-10-03' }), row(74, { round_date: '2026-09-02' }), row(70, { round_date: '2026-03-14' })];
    const holes = new Map(season.map((r) => [r.id, card(r.total_score!)]));
    const windows = (window: 'all' | 'season', of = holes as Map<string, ChPlayHole[]> | null) => {
      const res = toCourseHistory({ ...base, window, rawKey: 'n-finley%20gc', list: season, holes: of });
      return res.kind === 'ok' ? res.data.windows : null;
    };
    expect(windows('all')).toEqual({ all: 3, season: 2 });
    expect(windows('season')).toEqual({ all: 3, season: 2 });
    // The holes not loading takes nothing away either.
    expect(windows('season', null)).toEqual({ all: 3, season: 2 });
  });

  it('says the course in the hero and the figures', () => {
    const res = toCourseHistory({ ...base, rawKey: 'n-finley%20gc', list, holes: new Map() });
    expect(res.kind).toBe('ok');
    const h = res.kind === 'ok' ? res.data : null!;
    expect(h.name).toBe('Finley GC');
    expect(h.hero.kicker).toBe('Your history · 3 rounds');
    expect(h.hero.place).toBe('Chapel Hill, NC · Blue tees (2) · White (1)');
    expect(h.hero.figure).toMatchObject({ kind: 'average', early: 3 });
    expect(h.hero.figure.kind === 'average' && h.hero.figure.toPar).toBeCloseTo(4 / 3, 9);
    expect(h.figures.map((f) => [f.label, f.value, f.sub])).toEqual([
      ['Best', '70', 'Mar 14 · −2'],
      ['Last time', '76', 'Oct 3 · +4'],
      ['Rounds', '3', 'Since Sep 2025 · all practice'],
      ['Putts', '30.0', 'a round · 3 rounds'],
    ]);
    expect(h.lastTime).toMatchObject({ line: 'Oct 3 · 76 · Blue tees · Practice', note: 'Commit on the 7 tee' });
    expect(h.rounds.map((r) => r.score)).toEqual([76, 70, 74]);
    expect(h.holes).toEqual([]);
  });

  const nine = (total: number, over: Partial<ChCourseListRow> = {}) => row(total, { holes_played: 9, front_nine: total, back_nine: null, total_putts: 15, ...over });
  const figures = (rows: ChCourseListRow[]) => {
    const res = toCourseHistory({ ...base, rawKey: 'n-finley%20gc', list: rows, holes: new Map() });
    return Object.fromEntries((res.kind === 'ok' ? res.data : null!).figures.map((f) => [f.label, [f.value, f.sub]]));
  };

  it('RND-C24: Rounds counts what the line above counts, nines and practice named', () => {
    const f = figures([row(76, { round_type: 'tournament' }), row(72, { round_type: 'tournament', round_date: '2026-09-02' }), nine(38, { round_date: '2026-08-02' })]);
    expect(f.Rounds).toEqual(['3', 'Since Aug 2026 · 1 practice · average of 2 full rounds']);
  });

  it('RND-C24: one round with putts shows them; nines alone show theirs, said to be over 9 holes', () => {
    expect(figures([row(76, { total_putts: 31 }), nine(38, { total_putts: 15 })]).Putts).toEqual(['31', '1 round']);
    expect(figures([nine(38, { total_putts: 15 }), nine(40, { total_putts: 18 })]).Putts).toEqual(['16.5', 'over 9 holes · 2 nines']);
    expect(figures([row(76, { total_putts: null })]).Putts).toEqual([null, 'Putts not recorded']);
  });

  it('one round: Last time in the hero, Only round in the figures; the coach reads the player', () => {
    const res = toCourseHistory({ ...base, who: 'Lena', rawKey: 'n-marsh', list, holes: new Map() });
    const h = res.kind === 'ok' ? res.data : null!;
    expect(h.hero.kicker).toBe('Lena’s history · 1 round');
    expect(h.hero.figure).toMatchObject({ kind: 'last', value: 80 });
    expect(h.figures[0]!.label).toBe('Only round');
  });

  it('redirects a name key whose name now has a library id, and does not find a stranger course', () => {
    const linked = [row(72, { course_id: '0b3c6a1e-1111-4222-8333-944455556666' }), row(74)];
    expect(toCourseHistory({ ...base, rawKey: 'n-finley%20gc', list: linked, holes: null })).toEqual({ kind: 'redirect', key: '0b3c6a1e-1111-4222-8333-944455556666' });
    expect(toCourseHistory({ ...base, rawKey: 'n-nowhere', list, holes: null })).toEqual({ kind: 'notFound' });
    expect(toCourseHistory({ ...base, rawKey: 'bad key', list, holes: null })).toEqual({ kind: 'notFound' });
  });

  it('builds the hole figures from rounds with hole scores and says the coverage', () => {
    const rows = [row(74), row(73), row(75), row(72, { front_nine: null, back_nine: null })];
    const holes = new Map(rows.slice(0, 3).map((r) => [r.id, card(r.total_score!)] as const));
    const res = toCourseHistory({ ...base, rawKey: 'n-finley%20gc', list: rows, holes });
    const h = res.kind === 'ok' ? res.data : null!;
    expect(h.holes).toHaveLength(18);
    expect(h.holes[0]!.stats.n).toBe(3);
    expect(h.coverage).toBe('Hole stats from 3 of 4 rounds');
    expect(h.arc?.rounds).toBe(3);
  });
});
