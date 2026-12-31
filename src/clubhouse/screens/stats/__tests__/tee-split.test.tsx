// @vitest-environment jsdom
import { cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chTrack: vi.fn(), chTrail: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/stats', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_PLAYER } from '../../../preview/fixtures-stats';
import type { ChPlayerProfile } from '../../../data/stats-player';
import { keyFigure } from '../shs-figures';
import { teeSplit } from '../tee-split';
import { asPhone, painted, resetAddress, showPlayer } from './_shs-harness';

afterEach(() => {
  cleanup();
  resetAddress();
});

const drives = (left: number, hit: number, right: number, opp: number) => ({ missLeftCount: left, fairwaysHit: hit, missRightCount: right, fairwayOpportunities: opp });
const figures = (d: ReturnType<typeof drives>) => teeSplit(d).map((x) => [x.label, x.p]);

/** 31 Dec 2026: "Fairways hit 59%" stood over a strip that said 58%, and the strip's three parts came to 85. */
describe('where drives finish, as whole percents', () => {
  it('says the headline’s own fairway figure, names the misses with no side, and adds to 100', () => {
    expect(figures(drives(15, 82, 22, 140))).toEqual([
      ['Left', 11],
      ['Fairway', 59],
      ['Right', 15],
      ['Missed, side not logged', 15],
    ]);
  });
  it('has no fourth part when every miss has its side', () => {
    expect(figures(drives(6, 10, 4, 20))).toEqual([['Left', 30], ['Fairway', 50], ['Right', 20]]);
  });
  it('agrees with the headline and adds to 100 for every count', () => {
    for (let opp = 1; opp <= 60; opp++)
      for (let hit = 0; hit <= opp; hit++) {
        const left = Math.floor((opp - hit) / 3);
        const right = Math.floor((opp - hit) / 2);
        const parts = teeSplit(drives(left, hit, right, opp));
        const headline = Math.round(Math.round((hit / opp) * 1000) / 10); // safePercent, then the card's whole number
        expect(parts.find((x) => x.label === 'Fairway')!.p, `${hit}/${opp}`).toBe(headline);
        expect(parts.reduce((n, x) => n + x.p, 0), `${hit}/${opp}`).toBe(100);
        expect(parts.every((x) => x.p >= 0)).toBe(true);
      }
  });
  it('draws nothing where no drive was logged', () => {
    expect(teeSplit(drives(0, 0, 0, 0))).toEqual([]);
  });
});

describe('the Off the tee card', () => {
  it('its strip’s fairway share is the figure above it, and its key adds to 100', async () => {
    asPhone();
    const stats = { ...PREVIEW_PLAYER.stats!, ...drives(15, 82, 22, 140), fairwayPercentage: 58.6 };
    const data: ChPlayerProfile = { ...PREVIEW_PLAYER, stats };
    showPlayer(data);
    const tee = await painted('tee');
    const key = [...tee.querySelectorAll('.ch-shs-mini-key > span')].map((n) => n.textContent!);
    expect(key).toEqual(['Left 11%', 'Fairway 59%', 'Right 15%', 'Missed, side not logged 15%']);
    expect(tee.querySelector('.ch-shs-bigv')!.textContent).toBe(`${keyFigure(data, 'tee').value}%`);
    expect(tee.querySelectorAll('.ch-shs-stack > span')).toHaveLength(4);
  });
});
