import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));

import type { ChPlayerProfile } from '../../../data/stats-player';
import { PREVIEW_PLAYER_SHS as COACH, PREVIEW_PLAYER_SHS_SELF as SELF, previewShsPlayer } from '../../../preview/fixtures-stats-redesign';
import { byKind, byPar, chances, COLUMN_ROUNDS, glanceColumns, parScale, parSentence, partFacts, partHistory, sgRoundFacts, startHere, weakestSpot } from '../player-widgets';
import { asDesktop, resetAddress, showPlayer } from './_shs-harness';

const withExtra = (extra: Partial<ChPlayerProfile['extra']>, base = SELF): ChPlayerProfile => ({ ...base, extra: { ...base.extra, ...extra } });
const withStats = (over: Partial<NonNullable<ChPlayerProfile['stats']>>): ChPlayerProfile => ({ ...SELF, stats: { ...SELF.stats!, ...over } });
const win = (over: Partial<ChPlayerProfile['win']>): ChPlayerProfile => ({ ...SELF, win: { ...SELF.win, ...over } });

describe('startHere', () => {
  it('names the part the Strokes gained card calls the leak, with what it adds up to and the window before', () => {
    const s = startHere(SELF)!;
    expect(s).toMatchObject({ state: 'leak', part: 'approach', value: -1.2, rounds: 10, before: { value: -0.7, rounds: 10 } });
    expect(s.total).toBeCloseTo(-12);
    expect(s.columns).toHaveLength(10);
    // Oldest first, as every other round strip on the page.
    expect(s.columns[0]!.id).toBe(SELF.rounds.at(-1)!.id);
    expect(s.lost).toEqual({ n: 7, of: 10 });
  });
  it('a nine-hole round counts per 18, as the window’s own means do', () => {
    const r = SELF.rounds[0]!;
    const s = startHere({ ...SELF, rounds: [{ ...r, holes: 9, sgLegs: [0, -1, 0, 0] }] })!;
    expect(s.columns[0]!.value).toBe(-2);
  });
  it('a long window counts the same rounds the strokes gained page counts', () => {
    const lots = previewShsPlayer('lots')!;
    const s = startHere(lots)!;
    expect(lots.rounds.length).toBeGreaterThan(COLUMN_ROUNDS);
    expect(s.lost).toEqual(partHistory(lots).find((p) => p.part === s.part)!.lost);
  });
  it('the team’s figure is a coach’s only, even when the data carries it', () => {
    expect(startHere(SELF)!.team).toBeNull();
    expect(startHere(COACH)!.team).not.toBeNull();
  });
  it('with no part under zero it leads with the strongest and never invents a leak', () => {
    expect(startHere(win({ sgLegs: { tee: 0.2, approach: 0.6, around: 0.1, putting: 0 } }))).toMatchObject({ state: 'clean', part: 'approach', value: 0.6 });
  });
  it('waits while strokes gained waits', () => {
    expect(startHere(win({ sgPerRound: null }))).toBeNull();
  });
});

describe('partHistory', () => {
  const rounds = (legs: Array<ChPlayerProfile['rounds'][number]['sgLegs']>, holes = 18) => legs.map((sgLegs, i) => ({ ...SELF.rounds[0]!, id: `r${i}`, holes, sgLegs }));
  it('counts the rounds that lost strokes in each part, oldest first, per 18', () => {
    const [tee, approach, short, putting] = partHistory({ ...SELF, rounds: rounds([[1, -1, 0, null], [-0.5, -2, 0.2, null]], 9) });
    expect(tee!.columns.map((c) => c.value)).toEqual([-1, 2]);
    expect(tee!.lost).toEqual({ n: 1, of: 2 });
    expect(approach!.lost).toEqual({ n: 2, of: 2 });
    expect(short!.lost).toEqual({ n: 0, of: 2 });
    expect(putting!.lost).toEqual({ n: 0, of: 0 });
  });
  it('is not drawn from a single round with shots', () => {
    expect(partHistory({ ...SELF, rounds: rounds([[1, 1, 1, 1], [null, null, null, null]]) })).toEqual([]);
  });
});

describe('the strokes gained page', () => {
  const sgRounds = (...sg: Array<number | null>) => sg.map((v, i) => ({ ...SELF.rounds[0]!, id: `s${i}`, holes: 18, sg: v }));

  it('names the two ends of the trend, and counts only rounds that print above zero', () => {
    const f = sgRoundFacts(sgRounds(1.2, 0.04, null, -3, 0.3))!;
    expect([f.best.value, f.worst.value, f.above, f.of]).toEqual([1.2, -3, 2, 4]);
    expect(sgRoundFacts(sgRounds(1, null, 2))).toBeNull();
  });

  it('a nine-hole round counts per 18, as its dot is drawn', () => {
    const rounds = sgRounds(-1, 0, 0.5).map((r, i) => (i === 0 ? { ...r, holes: 9 } : r));
    expect(sgRoundFacts(rounds)!.worst.value).toBe(-2);
  });

  it('a part lists a rate only past its floor, and a Tour value only where one is loaded', () => {
    const thin = withStats({ girPctFromFairway: 80, girCountFromFairway: 40, girPctFromRough: 50, girCountFromRough: 1 });
    expect(partFacts(thin, 'approach')).toEqual([{ label: 'Greens from fairway', value: '80%', tour: null }]);
    expect(partFacts({ ...SELF, statsError: true } as ChPlayerProfile, 'tee')).toBeNull();
    for (const f of partFacts(SELF, 'putting')!) expect(f.label).toMatch(/^Made from /);
  });
});

describe('weakestSpot', () => {
  it('takes the distance furthest behind the Tour, and leaves one under its floor out', () => {
    expect(weakestSpot(SELF, 'approach')).toMatchObject({ where: 'Approaches from 50–125 yd', tour: '18 ft', sample: '55 shots' });
    const thin = withExtra({ approach: SELF.extra.approach!.map((b) => ({ ...b, belowFloor: true })) });
    expect(weakestSpot(thin, 'approach')).toBeNull();
  });
  it('putting: the band that costs the most makes, over ten putts', () => {
    const spot = weakestSpot(SELF, 'putting')!;
    const band = SELF.puttBands!.find((b) => spot.where.endsWith(b.label))!;
    expect(band.attempts).toBeGreaterThanOrEqual(10);
    expect(spot.tour).toBe(`${Math.round(band.bench!)}%`);
  });
  it('off the tee it names a side only on a clear lead', () => {
    const tee = (missLeftCount: number, missRightCount: number) => weakestSpot(withStats({ fairwayOpportunities: 40, fairwaysHit: 20, missLeftCount, missRightCount }), 'tee');
    expect(tee(12, 4)!.where).toBe('Misses go left most');
    expect(tee(4, 12)!.where).toBe('Misses go right most');
    expect(tee(8, 8)).toBeNull();
    expect(tee(2, 0)).toBeNull();
  });
  it('says nothing when the shots didn’t load', () => {
    expect(weakestSpot({ ...SELF, statsError: true }, 'approach')).toBeNull();
  });
});

describe('the hole by hole figures', () => {
  it('chances keep their counts, and under ten say so instead of a rate', () => {
    expect(chances(SELF)!.map((r) => [r.key, r.pct, r.made, r.of])).toEqual([['birdie', 23, 18, 77], ['par', 67, 120, 180], ['bounce', 11, 6, 54]]);
    const few = chances(withExtra({ holeSplits: { ...SELF.extra.holeSplits!, bounceBack: { made: 1, of: 4 } } }))!;
    expect(few[2]).toMatchObject({ pct: null, needs: 'Needs 10, has 4' });
    expect(chances(withExtra({ holeSplits: null }))).toBeNull();
  });
  it('by par is to par, the Tour’s average beside it, every mark on one scale with par on it', () => {
    const rows = byPar(SELF)!;
    expect(rows.map((r) => r.par)).toEqual([3, 4, 5]);
    expect(rows[1]!.tour).toBeCloseTo(-0.03);
    const s = parScale(rows);
    for (const v of [0, ...rows.flatMap((r) => [r.toPar, r.tour!])]) expect(s.at(v) >= 0 && s.at(v) <= 100).toBe(true);
    // (0.32 + 0.03) a hole over 106 of 180 holes, on an 18-hole round.
    expect(parSentence(rows)).toBe('Par 4s cost the most against the Tour: 3.7 strokes a round.');
    expect(parSentence(rows.map((r) => ({ ...r, tour: null })))).toBeNull();
  });
  it('one kind of round alone compares with nothing', () => {
    expect(byKind(SELF)).toHaveLength(3);
    expect(byKind(withStats({ practiceRounds: 0, practiceScoringAvg: null, qualifyingRounds: 0, qualifyingScoringAvg: null }))).toBeNull();
  });
  it('the kinds of round are the scoring page’s own figures, each against the window’s average', () => {
    const data = { ...withStats({ tournamentRounds: 4, tournamentScoringAvg: 72, qualifyingRounds: 6, qualifyingScoringAvg: 75.8, practiceRounds: 0, practiceScoringAvg: null }), win: { ...SELF.win, avg: 74.3 } };
    const rows = byKind(data)!;
    expect(rows.map((r) => [r.type, r.rounds, r.avg])).toEqual([['tournament', 4, 72], ['qualifier', 6, 75.8]]);
    expect(rows.map((r) => r.off.toFixed(1))).toEqual(['-2.3', '1.5']);
    expect(byKind({ ...data, statsError: true })).toBeNull();
  });
  it('the glance columns need three rounds and stop at twenty', () => {
    expect(glanceColumns(previewShsPlayer('one')!, 'Fairways')).toBeNull();
    expect(glanceColumns(previewShsPlayer('lots')!, 'Fairways')!.bars).toHaveLength(COLUMN_ROUNDS);
    expect(glanceColumns(SELF, 'Putts')).toBeNull();
  });
});

describe('the cards on the page', () => {
  const was = Element.prototype.scrollIntoView;
  let landed: string | null = null;
  beforeEach(() => {
    asDesktop();
    resetAddress();
    // jsdom lays nothing out, so it has no scrollIntoView; what it was called on is the landing.
    landed = null;
    Element.prototype.scrollIntoView = function (this: Element) {
      landed = this.getAttribute('data-ch-anchor');
    };
  });
  afterEach(() => {
    cleanup();
    Element.prototype.scrollIntoView = was;
  });
  const go = (id: string) => document.querySelector<HTMLElement>(`[data-ch="stats-card"][data-go="${id}"]`);
  const show = async (data: ChPlayerProfile) => {
    await showPlayer(data);
    await waitFor(() => expect(go('goals')).not.toBeNull());
  };

  it.each([
    ['start', 'Approach'],
    ['chances', 'Scoring'],
    ['bypar', 'Scoring'],
    ['toughest', 'Scoring'],
    ['kinds', 'Scoring'],
  ])('%s opens %s', async (id, title) => {
    await show(SELF);
    fireEvent.click(within(go(id)!).getAllByRole('button')[0]!);
    await waitFor(() => expect(document.querySelector('.ch-shs-dfull__t')?.textContent).toBe(title));
  });

  it.each([
    ['chances', 'chances'],
    ['bypar', 'by-par'],
    ['toughest', 'toughest'],
    ['kinds', 'round-type'],
  ])('%s lands on its own block of the scoring page', async (id, anchor) => {
    await show(SELF);
    fireEvent.click(within(go(id)!).getAllByRole('button')[0]!);
    await waitFor(() => expect(landed).toBe(anchor));
  });

  it('the newest rounds open the rounds themselves and never the card under them', async () => {
    const id = '7d1f5c1e-0f0b-4a53-9a35-2f5f0f1f7a10';
    await show({ ...SELF, rounds: SELF.rounds.map((r, i) => (i ? r : { ...r, id })) });
    const link = within(go('rounds')!).getAllByRole('link')[0]!;
    expect(link.getAttribute('href')).toBe(`/golf/dashboard/rounds/${id}`);
    link.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(link);
    expect(document.querySelector('.ch-shs-dfull__t')).toBeNull();
  });

  it('a card with nothing loaded is not drawn, and the section goes with the last of them', async () => {
    await show({ ...SELF, statsError: true, extra: { ...SELF.extra } });
    expect(screen.queryByRole('heading', { name: 'Hole by hole' })).toBeNull();
    for (const id of ['chances', 'bypar', 'toughest', 'kinds']) expect(go(id)).toBeNull();
  });

  it('a player never sees a team figure', async () => {
    await show({ ...SELF, teamAvg: 72.4 });
    expect(document.body.textContent).not.toContain('Rest of the team');
    expect(go('start')!.textContent).not.toContain('team');
    cleanup();
    await show({ ...COACH, teamAvg: 72.4 });
    expect(go('scoring')!.textContent).toContain('Rest of the team');
  });

  it('the key names a ring only when one is drawn', async () => {
    const none = { tee: null, approach: null, around: null, putting: null, total: null, rounds: 2 };
    await show(SELF);
    expect(go('sg')!.textContent).toContain('a brass ring is');
    cleanup();
    await show(withExtra({ sgCompare: { ...SELF.extra.sgCompare!, previous: { ...SELF.extra.sgCompare!.previous, ...none } } }));
    expect(go('sg')!.textContent).not.toContain('a brass ring is');
    expect(document.querySelector('.ch-shp-was')).toBeNull();
  });

  it('a finished focus area has its own place under Goals', async () => {
    await show({ ...SELF, focusAreas: [{ id: 'f9', title: 'Lag putting', baseline: 3, current: 2, target: 2, metric: null, status: 'completed' }] });
    // The overview has room for it too, and only the goal counts as active.
    expect(go('goals')!.textContent).toMatch(/Lag putting.*From/);
    expect(go('goals')!.textContent).toContain('1 active');
    fireEvent.click(within(go('goals')!).getAllByRole('button')[0]!);
    await waitFor(() => expect(screen.getByText('Lag putting')).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Finished focus areas' })).toBeTruthy();
    expect(screen.getByText(/No focus areas open/)).toBeTruthy();
  });

  it('the strokes gained page shows each part round by round, and Rounds rings the best score', async () => {
    await show(SELF);
    fireEvent.click(within(go('sg')!).getAllByRole('button')[0]!);
    const card = (await screen.findByRole('heading', { name: 'Each part, round by round' })).closest('section')!;
    expect(within(card).getAllByRole('listitem')).toHaveLength(4);
    expect(card.textContent).toMatch(/Lost strokes in \d+ of \d+/);
    cleanup();
    await show(SELF);
    fireEvent.click(within(go('rounds')!).getAllByRole('button')[0]!);
    await screen.findByRole('heading', { name: 'Every round' });
    const best = String(Math.min(...SELF.rounds.filter((r) => r.holes === 18).map((r) => r.score)));
    const ringed = [...document.querySelectorAll('.ch-shs-score.is-best')].map((e) => e.textContent);
    expect(ringed.length).toBeGreaterThan(0);
    expect(new Set(ringed)).toEqual(new Set([best]));
  });
});
