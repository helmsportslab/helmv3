// @vitest-environment jsdom
import { act, cleanup, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The player's Stats cards: what each says once, what an empty one says, and that the page loads as it was sent (Stats root causes). */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/clubhouse/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));

import type { ChPlayerProfile } from '../../../data/stats-player';
import { PREVIEW_PLAYER } from '../../../preview/fixtures-stats';
import { CH_TYPE_SCALE_EVENT } from '../../../lib/dynamic-type';
import { driveSplit } from '../shs-figures';
import { partStrip } from '../StatsPlayerPhoneShs';
import { StatsPlayer } from '../StatsPlayer';
import { asDesktop, asPhone, painted, resetAddress, showPlayer, tree } from './_shs-harness';

beforeEach(() => {
  asPhone();
  resetAddress();
});
afterEach(() => {
  cleanup();
  asDesktop();
  document.documentElement.style.removeProperty('--ch-type-scale');
});

const stats = PREVIEW_PLAYER.stats!;
const withStats = (over: Partial<typeof stats>): ChPlayerProfile => ({ ...PREVIEW_PLAYER, stats: { ...stats, ...over } });

describe('the drives on the Off the tee card (STAT-C44)', () => {
  const s = { fairwaysHit: 17, missLeftCount: 3, missRightCount: 3, fairwayOpportunities: 28 };
  it('17 of 28 fairways reads 61 in the bar as in the headline, and the parts add to 100 with the drives that had no side', () => {
    const parts = driveSplit(s);
    expect(parts.map((p) => p.label)).toEqual(['Left', 'Fairway', 'Right', 'No side']);
    expect(parts.find((p) => p.label === 'Fairway')!.p).toBe(61);
    expect(parts.reduce((a, p) => a + p.p, 0)).toBe(100);
    expect(parts.reduce((a, p) => a + p.count, 0)).toBe(28);
  });
  it('names no fourth part when every drive has a side', () => {
    expect(driveSplit({ ...s, missLeftCount: 5, missRightCount: 6 })).toHaveLength(3);
  });
  it('the card draws every part', async () => {
    showPlayer(withStats({ ...s, fairwayPercentage: (17 / 28) * 100 }));
    const card = await painted('tee');
    expect(card.querySelectorAll('.ch-shs-stack > span')).toHaveLength(4);
    expect(card.querySelector('.ch-shs-mini-key')!.textContent).toMatch(/61.*No side/s);
  });
});

describe('a card with nothing in it yet (STAT-C27)', () => {
  it('says the 5 to 10 ft rate once: in the rails, not again in the strip', () => {
    expect(partStrip(PREVIEW_PLAYER, 'putting').map((x) => x.t)).toEqual(['Three-putts / round']);
  });
  it('one round with no shots: no part of the game says "No data" more than once, and what waits is one line', async () => {
    showPlayer({
      ...withStats({
        drivingDistanceAvg: null, drivingDistanceStd: null, drivingDistanceDriverOnly: null, drivingDistanceNonDriverOnly: null, girPercentage: null, girPct175_200: null, girPct200_225: null,
        girCountByDistance: Object.fromEntries(Object.keys(stats.girCountByDistance).map((k) => [k, 0])) as typeof stats.girCountByDistance,
        scrambleCountByDistance: Object.fromEntries(Object.keys(stats.scrambleCountByDistance).map((k) => [k, 0])) as typeof stats.scrambleCountByDistance,
        scrambleAttempts: 0, sandSaveAttempts: 0, scrambleFringeAttempts: 0, scramblingPctFringe: null, scramblingPct0_10: null,
        avgProximityFeet: null, scramblingPercentage: null, sandSavePercentage: null, threePuttsPerRound: null, fairwayOpportunities: 0, fairwayPercentage: null,
      } as Partial<typeof stats>),
      puttBands: null,
      puttBandsNine: null,
    } as ChPlayerProfile);
    await painted('putting');
    for (const go of ['tee', 'approach', 'short', 'putting']) {
      const text = document.querySelector(`[data-go="${go}"]`)!.textContent!;
      expect((text.match(/No data/g) ?? []).length, `${go}: ${text}`).toBeLessThanOrEqual(1);
    }
  });
});

describe('the page loads as it was sent (EAR-C59)', () => {
  it('takes over the server’s page with no difference to warn about', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const recovered = vi.fn();
    const page = tree(<StatsPlayer data={PREVIEW_PLAYER} coachId={null} />);
    const box = document.createElement('div');
    document.body.append(box);
    box.innerHTML = renderToString(page);
    let root: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(box, page, { onRecoverableError: recovered });
    });
    try {
      expect(recovered).not.toHaveBeenCalled();
      expect(error.mock.calls.filter((c) => /hydrat|did not match/i.test(String(c[0])))).toEqual([]);
    } finally {
      act(() => root.unmount());
      box.remove();
      error.mockRestore();
    }
  });

  it('a larger Text Size reflows it when the size itself is written, not on any other style on the page', async () => {
    showPlayer(PREVIEW_PLAYER);
    await painted('tee');
    const page = document.querySelector('.ch-shs')!;
    const html = document.documentElement;
    html.style.setProperty('--ch-type-scale', '1.24');
    await act(async () => {});
    expect(page.classList.contains('is-big')).toBe(false);
    act(() => void window.dispatchEvent(new Event(CH_TYPE_SCALE_EVENT)));
    expect(page.classList.contains('is-big')).toBe(true);
    expect(screen.getAllByRole('heading').length).toBeGreaterThan(0);
  });
});
