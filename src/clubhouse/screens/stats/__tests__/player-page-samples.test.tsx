// @vitest-environment jsdom
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The player's Stats page on a phone: what is active, what strokes gained waits for, and a rate's sample (Stats root causes). */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/clubhouse/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));

import type { ChPlayerProfile } from '../../../data/stats-player';
import { PREVIEW_PLAYER } from '../../../preview/fixtures-stats';
import { glanceTiles, keyFigure, sgWait } from '../shs-figures';
import { partRails, partStrip } from '../StatsPlayerPhoneShs';
import { asDesktop, asPhone, painted, resetAddress, showPlayer } from './_shs-harness';

beforeEach(() => {
  asPhone();
  resetAddress();
});
afterEach(() => {
  cleanup();
  asDesktop();
});

const stats = PREVIEW_PLAYER.stats!;
const withStats = (over: Partial<typeof stats>): ChPlayerProfile => ({ ...PREVIEW_PLAYER, stats: { ...stats, ...over } });
const withRounds = (n: number, viewer: ChPlayerProfile['viewer'] = 'player', posted = n): ChPlayerProfile => ({
  ...PREVIEW_PLAYER,
  viewer,
  win: { ...PREVIEW_PLAYER.win, rounds: posted, sgRounds: Math.ceil(n), effRounds: posted, effSgRounds: n },
});

describe('the Goals card counts what is active (new-stats-4)', () => {
  const goal = PREVIEW_PLAYER.goals[0]!;
  it('one active, one dropped, one missed and one partly reached read 1 active', async () => {
    showPlayer({
      ...PREVIEW_PLAYER,
      focusAreas: [],
      goals: [goal, ...['abandoned', 'missed', 'partial'].map((state) => ({ ...goal, id: state, title: `A ${state} goal`, state }))],
    });
    await painted('goals');
    const card = document.querySelector('[data-go="goals"]')!;
    expect(card.textContent).toContain('1 active');
    expect(card.textContent).not.toMatch(/abandoned|missed|partial/);
  });
  it('a goal waiting for a first round still counts', async () => {
    showPlayer({ ...PREVIEW_PLAYER, focusAreas: [], goals: [goal, { ...goal, id: 'w', title: 'Waiting', state: 'pending_baseline' }] });
    await painted('goals');
    expect(document.querySelector('[data-go="goals"]')!.textContent).toContain('2 active');
  });
});

describe('what strokes gained waits for (stats-16)', () => {
  it('1 round with shots of 3 posted says both numbers', () => {
    expect(sgWait(withRounds(1, 'player', 3))).toBe('Needs 3 rounds with shots. You have 1.');
    expect(sgWait(withRounds(0, 'player', 3))).toBe('Needs 3 rounds with shots. You have none yet.');
  });
  it('putting and around the green need 5, so 4 rounds says 5', () => {
    expect(sgWait(withRounds(4), 'putting')).toBe('Needs 5 rounds with shots. You have 4.');
    expect(sgWait(withRounds(4), 'around')).toContain('Needs 5');
  });
  it('a coach reads the player’s name, and nine-hole rounds are explained', () => {
    expect(sgWait(withRounds(1.5, 'coach', 3))).toBe(`Needs 3 rounds with shots. ${PREVIEW_PLAYER.firstName} has 1.5, counting 9-hole rounds as half.`);
  });
  it('with the rounds and still no figure it does not ask for rounds the player has', () => {
    expect(sgWait(withRounds(8), 'putting')).toBe('No strokes gained for this part yet');
  });
});

describe('a card’s rates say how many shots they come from (stats-09)', () => {
  it('one approach from 175 yards and one chip: no bar, and the caption says why', () => {
    const rails = partRails(withStats({ girPct175_200: 100, girCountByDistance: { ...stats.girCountByDistance, '175_200': 1 } }), 'approach')!;
    expect(rails.rows.find((r) => r.label === '175–200')!.value).toBeNull();
    expect(rails.caption).toContain('A dash has under 10 shots');
    const short = partRails(withStats({ scramblingPct0_10: 100, scrambleCountByDistance: { ...stats.scrambleCountByDistance, '0_10': 1 } }), 'short')!;
    expect(short.rows.find((r) => r.label === 'Inside 10 yds')!.value).toBeNull();
  });
  it('a band between the floors is an outline', () => {
    const rails = partRails(withStats({ girPct175_200: 25, girPct125_150: 50, girCountByDistance: { ...stats.girCountByDistance, '125_150': 30, '175_200': 12 } }), 'approach')!;
    expect(rails.rows.find((r) => r.label === '175–200')!.value).toBe(25);
    expect(rails.rows.find((r) => r.label === '175–200')!.early).toBe(true);
    expect(rails.rows.find((r) => r.label === '125–150')!.early).toBeUndefined();
  });
  it('the strip carries the count, and one missed green is not 100% missed short', () => {
    const strip = partStrip(withStats({ approachMissTotal: 1, approachMissShortPct: 100, girPctFromFairway: null, girCountFromFairway: 40, girCountFromRough: 12 }), 'approach');
    expect(strip.map((x) => x.note)).toEqual(['Rate unavailable · 40 approaches', '12 approaches, early read', '1 missed green, needs 20']);
    expect(strip[0]!.v).toBeNull();
    const measured = partStrip(withStats({ girPctFromFairway: 0, girCountFromFairway: 40 }), 'approach');
    expect(measured[0]).toMatchObject({ v: '0', note: '40 approaches' });
    expect(strip[2]!.v).toBeNull();
  });
  it('two chances up and down is no headline rate, on the card or the tile', () => {
    const data = withStats({ scrambleAttempts: 2, scramblesMade: 2, scramblingPercentage: 100 });
    expect(keyFigure(data, 'short')).toMatchObject({ value: null, needs: 'Needs 10 chances' });
    expect(glanceTiles(data).find((t) => t.label === 'Scrambling')).toMatchObject({ value: null, meta: 'Needs 10 chances' });
  });
});
