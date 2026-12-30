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
import { ApproachBands } from '../GameDetail';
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

  it('the feature chevron is a real button and opens exactly once', () => {
    const { onOpen } = one(true);
    const chev = screen.getByRole('button', { name: 'Open scoring average details' });
    fireEvent.click(chev);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('a plain card draws no chevron button', () => {
    one();
    expect(document.querySelector('.ch-shs-dlink')).toBeNull();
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
    expect([...document.querySelectorAll('[data-ch="stats-glance"] .t')].map((t) => t.textContent)).toEqual(['Fairways', 'Greens', 'Scrambling', 'Putts', 'Birdies', 'Bogeys']);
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

describe('Player scorecard and round history', () => {
  it('shows pooled saves, eligible chances and actual scope with the trend visible and exact values on demand', async () => {
    showPlayer(PREVIEW_PLAYER_SHS);
    await painted('scoring');
    const glance = document.querySelector('.ch-shs-glance')!;
    expect(glance.textContent).toContain('46% 33 of 71 missed greens saved');
    expect(glance.textContent).toContain('77 of 164 in regulation');
    expect(glance.textContent).toContain('74 of 118 eligible');
    expect(glance.textContent).not.toContain('Tour 66%');
    expect(document.querySelector('.ch-shs-scope')?.textContent).toContain('6 practice rounds included');
    expect(document.querySelector<HTMLDetailsElement>('.ch-shs-trend')?.open).toBe(true);
    expect(document.querySelector<HTMLDetailsElement>('.ch-shs-trend .ch-values')?.open).toBe(false);
    expect(document.querySelectorAll('.ch-shs-trend tbody tr')).toHaveLength(10);
  });

  it('shows the production exclusion on the summary and on the detail', async () => {
    const d = PREVIEW_PLAYER_SHS_SELF;
    showPlayer({ ...d, practiceExcluded: true, rounds: d.rounds.filter(r => r.type !== 'practice') });
    fireEvent.click(await painted('rounds'));
    await waitFor(() => expect(detailShown()).toBe('sd-rounds'));
    for (const selector of ['.ch-shs-scope', '.ch-shs-context']) {
      expect(document.querySelector(selector)?.textContent).toContain('18 holes · Practice rounds excluded');
    }
  });

  it('names the type, course and score on a routable round and keeps fixture-only rows unlinked', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const rounds = PREVIEW_PLAYER_SHS.rounds.map((round, i) => i === 1 ? { ...round, id } : round);
    showPlayer({ ...PREVIEW_PLAYER_SHS, rounds });
    fireEvent.click(await painted('rounds'));
    await waitFor(() => expect(detailShown()).toBe('sd-rounds'));
    const links = document.querySelectorAll('.ch-shs-rlist a');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/golf/dashboard/rounds/' + id);
    expect(links[0]?.getAttribute('aria-label')).toMatch(/Pine Needles.*18 holes.*Qualifier.*75/);
    expect(links[0]?.querySelector('.c span')?.textContent).toContain('Qualifier');
  });

  it('limits only the list, retaining the window and separate team destinations', async () => {
    showPlayer(PREVIEW_PLAYER_SHS);
    fireEvent.click(await painted('rounds'));
    await waitFor(() => expect(detailShown()).toBe('sd-rounds'));
    const hero = document.querySelector('.ch-shs-d-hero')!;
    const original = hero.textContent;
    const select = document.querySelector('.ch-shs-history select')!;
    for (const [value, count] of [['practice', 6], ['qualifier', 3], ['tournament', 1], ['all', 10]] as const) {
      fireEvent.change(select, { target: { value } });
      expect(document.querySelectorAll('.ch-shs-rlist li')).toHaveLength(count);
      expect(hero.textContent).toEqual(original);
    }
    expect([...document.querySelectorAll('.ch-shs-separate a')].map(a => a.getAttribute('href'))).toEqual(['/golf/dashboard/practice', '/golf/dashboard/tournaments/history']);
  });
});

it('keeps reconciled hole counts without score symbols, omitting incomplete partitions', async () => {
  showPlayer(PREVIEW_PLAYER_SHS);
  await painted('scoring');
  const counts = [...document.querySelectorAll('.ch-shs-outcomes dd')].map(el => Number(el.textContent));
  expect(counts).toEqual([20, 100, 48, 12]);
  expect(counts.reduce((sum, n) => sum + n)).toBe(PREVIEW_PLAYER_SHS.stats!.holesPlayed);
  cleanup();
  showPlayer({ ...PREVIEW_PLAYER_SHS, stats: { ...PREVIEW_PLAYER_SHS.stats!, totalPars: 99 } });
  await painted('scoring');
  expect(document.querySelector('.ch-shs-outcomes')).toBeNull();
});

it('retains approach samples without claiming the unsourced Tour gap', async () => {
  showPlayer(PREVIEW_PLAYER_SHS);
  fireEvent.click(await painted('approach'));
  await waitFor(() => expect(detailShown()).toBe('gm-approach'));
  const text = document.querySelector('[data-ch-shs-detail]')!.textContent;
  expect(text).toContain('40 ft');
  expect(text).toContain('72 shots');
  expect(text).not.toContain('biggest gap to the Tour');
  expect(text).not.toContain('In short');
  expect(text).toContain('72 approaches finished an average of 40.0 ft');
  expect(text).toContain('Tour comparisons unavailable');
});

it('keeps the illustrative shot counts without implying an impossible whole-hit rate', async () => {
  const stats = PREVIEW_PLAYER_SHS.stats!;
  expect(stats.girCountByDistance['50_75']).toBe(10);
  expect(stats.girPct50_75).toBeNull();
  expect(stats.girPct75_100).toBeNull();
  showPlayer(PREVIEW_PLAYER_SHS);
  fireEvent.click(await painted('approach'));
  await waitFor(() => expect(detailShown()).toBe('gm-approach'));
  const text = document.querySelector('[data-ch-shs-detail]')!.textContent;
  expect(text).toContain('Rate unavailable · 70 approaches');
  expect(text).not.toContain('No fairway approaches');
});

describe('Approach evidence', () => {
  it('keeps the sample with each measured band and opens missing reasons without opening the card', async () => {
    showPlayer(PREVIEW_PLAYER_SHS);
    const el = await painted('approach');
    expect(el.querySelector('.ch-shs-strip')?.textContent).toContain('Rate unavailable · 70 approaches');
    const bands = el.querySelector('.ch-shs-bands')!;
    const rates = Array.from(bands.querySelectorAll('.ch-shs-mr'), row => row.textContent);
    expect(rates).toEqual([expect.stringMatching(/100–125.*23 shots.*57%/), expect.stringMatching(/125–150.*32 shots.*44%/)]);
    const toggle = bands.querySelector('summary')!;
    fireEvent.click(toggle);
    expect(toggle.closest('details')?.open).toBe(true);
    expect(bands.querySelectorAll('dd')).toHaveLength(5);
    expect(document.querySelector('[data-ch-shs-detail]')).toBeNull();
  });

  it('renders a measured zero and never draws a rate for a missing value', () => {
    const { container } = render(<ApproachBands rows={[
      { label: '75–100', sample: '32 shots', value: 0 },
      { label: '100–125', needs: 'Too few shots', value: null },
    ]} />);
    expect(container.querySelectorAll('.ch-shs-mr')).toHaveLength(1);
    expect(container.querySelector('.ch-shs-mr')?.textContent).toContain('0%');
    expect(container.querySelector('dt')?.textContent).toBe('100–125 yd');
    expect(container.querySelector('dd')?.textContent).toBe('Too few shots');
  });
});
