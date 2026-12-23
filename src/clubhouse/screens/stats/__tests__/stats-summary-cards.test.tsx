import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic: hapticSpy, hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));

import { PREVIEW_PLAYER_SHS, PREVIEW_PLAYER_SHS_SELF } from '../../../preview/fixtures-stats-redesign';
import { pressScaleOptIn } from '../../../lib/press';
import { SummaryCard } from '../SummaryCard';
import { StatsPlayer } from '../StatsPlayer';
import { asDesktop, asPhone, browserBack, card, detailShown, painted, resetAddress, showPlayer, tree } from './_shs-harness';
import { accessibleName, expectLabelInName } from '../../../__tests__/label-in-name';

beforeEach(() => {
  hapticSpy.mockClear();
  asPhone();
  resetAddress();
});
afterEach(() => {
  cleanup();
  asDesktop();
});

/** Stats-home criterion 67 and the chart half of 68, at the card itself. */
describe('SummaryCard', () => {
  const one = (feature = false) => {
    const onOpen = vi.fn();
    render(
      <SummaryCard go="scoring" onOpen={onOpen} title="Scoring average" ariaLabel="Scoring average 73. Open details" feature={feature}>
        <div data-testid="chart" data-ch-no-open="">
          <span data-testid="in-chart" />
        </div>
        <button type="button" data-testid="inner">
          x
        </button>
      </SummaryCard>,
    );
    return { onOpen, el: screen.getByRole('button', { name: /Scoring average 73/ }) };
  };

  it('a tap opens, silently (opening is navigation, Article XX)', () => {
    const { onOpen, el } = one();
    fireEvent.click(el);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('its keyboard and VoiceOver path is one real button, and nothing inside is nested in it (STATS-8)', () => {
    const { el } = one();
    expect(el.tagName).toBe('BUTTON');
    expect(el.childElementCount).toBe(0);
    expect(el.closest('section')?.getAttribute('role')).toBeNull();
    expect(el.closest('section')?.hasAttribute('tabindex')).toBe(false);
  });

  it('a key pressed on something inside the card does not open the card', () => {
    const { onOpen } = one();
    fireEvent.keyDown(screen.getByTestId('inner'), { key: 'Enter' });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('a tap or drag ending on the chart never opens it', () => {
    const { onOpen } = one();
    fireEvent.click(screen.getByTestId('chart'));
    fireEvent.click(screen.getByTestId('in-chart'));
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Tab stops once a card, the feature card too: its chevron is drawn, not a second button', () => {
    for (const feature of [false, true]) {
      const { onOpen } = one(feature);
      const stops = document.querySelectorAll('[data-ch="stats-card"] button:not([data-testid]), [data-ch="stats-card"] a');
      expect(stops).toHaveLength(1);
      fireEvent.click(stops[0]!);
      expect(onOpen).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  // CH-1606 as changed by the owner on 2026-12-16 ("Alright let's get all the premium shit in there"): a full-width card
  // that opens something scales to 0.98 under the finger, through the shared press; rows, tabs and links still never scale.
  it('a press deepens the surface and scales the card to 0.98 (owner 2026-12-16; CH-1606)', () => {
    one();
    const section = document.querySelector<HTMLElement>('[data-ch="stats-card"]')!;
    expect(section.getAttribute('data-ch-press-scale')).toBe('.98');
    expect(pressScaleOptIn(section)).toBe(0.98);
    // The press controller marks the pressed card from this, and the wash is drawn from `data-ch-pressed`.
    expect(section.hasAttribute('data-ch-pressable')).toBe(true);
  });
});

describe("production’s ?area= deep links on the phone", () => {
  const arrive = (area: string) => {
    window.history.replaceState(null, '', `/golf/dashboard/stats?area=${area}`);
    return render(tree(<StatsPlayer data={PREVIEW_PLAYER_SHS_SELF} coachId={null} initialArea={area} />));
  };

  it.each([
    ['putting', 'gm-putting'],
    ['driving', 'gm-tee'],
    ['short-game', 'gm-short'],
    ['standing', 'sd-sg'],
    ['rounds', 'sd-rounds'],
  ])('?area=%s opens %s in place, and Back reaches the summary without the area', async (area, hash) => {
    arrive(area);
    await waitFor(() => expect(detailShown()).toBe(hash));
    await browserBack();
    await waitFor(() => expect(detailShown()).toBeNull());
    expect(window.location.search).toBe('');
  });

  it('an area production has and this screen does not (home) opens the summary', async () => {
    arrive('home');
    await painted('scoring');
    expect(detailShown()).toBeNull();
  });
});

describe('each summary card opens its detail and Back returns', () => {
  it.each([
    ['scoring', 'gm-scoring'],
    ['sg', 'sd-sg'],
    ['tee', 'gm-tee'],
    ['approach', 'gm-approach'],
    ['short', 'gm-short'],
    ['putting', 'gm-putting'],
    ['rounds', 'sd-rounds'],
    ['goals', 'sd-goals'],
  ])('%s', async (go, hash) => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    const el = await painted(go);
    fireEvent.click(el);
    await waitFor(() => expect(detailShown()).toBe(hash));
    expect(window.location.hash).toBe(`#${hash}`);
    // The summary behind is out of reach while a detail shows.
    expect(card(go)!.closest('[inert]')).not.toBeNull();
    await browserBack();
    await waitFor(() => expect(window.location.hash).toBe(''));
    await waitFor(() => expect(card(go)!.closest('[inert]')).toBeNull());
  });

  it('dragging on the scoring chart does not open the detail', async () => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    await painted('scoring');
    const chart = document.querySelector<HTMLElement>('[data-ch="stats-hero-chart"]')!;
    fireEvent.click(chart);
    expect(detailShown()).toBeNull();
    expect(window.location.hash).toBe('');
  });

  it('the card’s own key opens it, as Enter on it does', async () => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    fireEvent.click((await painted('sg')).querySelector('.ch-shs-sum__key')!);
    await waitFor(() => expect(detailShown()).toBe('sd-sg'));
  });

  it('the coach reads "Player stats" on the back key, the player "My stats" (criteria 28, 47)', async () => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    fireEvent.click(await painted('sg'));
    await waitFor(() => expect(document.querySelector('[data-ch="stats-back"]')?.textContent).toMatch(/My stats/));
    cleanup();
    resetAddress();
    showPlayer(PREVIEW_PLAYER_SHS);
    fireEvent.click(await painted('sg'));
    await waitFor(() => expect(document.querySelector('[data-ch="stats-back"]')?.textContent).toMatch(/Player stats/));
  });
});

/** Criterion 69: what each At a glance tile opens. */
describe('At a glance', () => {
  it.each([
    ['Greens', 'gm-approach'],
    ['Fairways', 'gm-tee'],
    ['Scrambling', 'gm-short'],
    ['Putts', 'gm-putting'],
    ['Birdies', 'gm-scoring'],
    ['Bogeys', 'gm-scoring'],
  ])('%s opens %s', async (label, hash) => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    await painted('scoring');
    const tile = [...document.querySelectorAll<HTMLElement>('[data-ch="stats-glance"]')].find((t) => t.querySelector('.t')?.textContent === label)!;
    fireEvent.click(tile);
    await waitFor(() => expect(detailShown()).toBe(hash));
  });

  it('draws six tiles in the drawn order (criterion 15)', async () => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    await painted('scoring');
    expect([...document.querySelectorAll('[data-ch="stats-glance"] .t')].map((t) => t.textContent)).toEqual(['Greens', 'Fairways', 'Scrambling', 'Putts', 'Birdies', 'Bogeys']);
  });

  /** F-0011 (WCAG 2.5.3, axe label-content-name-mismatch): the tiles' aria-labels read "Greens 62%, …" while the tile shows "Greens62%…". */
  it('F-0011: each tile is named by what it shows, its label, figure and line in order, then where it goes', async () => {
    showPlayer(PREVIEW_PLAYER_SHS_SELF);
    await painted('scoring');
    for (const tile of document.querySelectorAll<HTMLElement>('[data-ch="stats-glance"]')) {
      expect(tile).not.toHaveAttribute('aria-label');
      const t = tile.querySelector('.t')!.textContent!;
      expectLabelInName(tile, `${t} ${tile.querySelector('.v')!.textContent}`);
      expect(accessibleName(tile)).toMatch(new RegExp(`^${t} .+ ${tile.querySelector('.m')!.textContent}\\. Open `));
    }
  });
});
