import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../preview/fixtures-tournaments';
import { shapeEvent } from '../data/tournaments-shape';
import { rowsOf } from './tournament-rows';
import { LIVE_REFRESH_MS } from '../screens/tournaments/live-refresh';
import { EventDesk } from '../screens/tournaments/EventDesk';
import { parseScope } from '../screens/tournaments/compare/scope';
import type { ChTourDeskData, ChTourDeskSearch, ChTourLoad } from '../screens/tournaments/types';
import './dialog-polyfill';

const replace = vi.fn();
const push = vi.fn();
const router = { refresh: vi.fn(), push, replace };
vi.mock('next/navigation', () => ({ usePathname: () => '/golf/dashboard/tournaments', useRouter: () => router }));

beforeEach(() => {
  replace.mockClear();
  router.refresh.mockClear();
});
afterEach(cleanup);

/**
 * The event desk (P016, board `EventDesk` with `Contribution`, `Holes` and the evidence drawer). Catalog: CH-16201 and
 * CH-16401 (the page states), CH-16220 (the scorecards didn’t load), CH-16221 (the field didn’t load), CH-16222 (the
 * rounds didn’t load), CH-16320 (no scores yet), CH-16321 (no hole-by-hole scores).
 * Figures come from the preview fixture: Oakmont 287, 286, 285 (858, −6), third of 14, 11 of 15 team scorecards with shot
 * data, Jonah’s 69 in round 3 the team’s best score and the only one of his three rounds that counted.
 */
const fixture = tourFixture('ready');
const oak = fixture.desks.e33!;
const tab = (t: ChTourDeskSearch['tab'], more: Partial<ChTourDeskSearch> = {}): ChTourDeskSearch => ({ tab: t, round: 'all', view: 'team', holes: 'to-par', ...more });

const draw = (data: ChTourDeskData, search: ChTourDeskSearch, opts: { phone?: boolean; load?: ChTourLoad } = {}) =>
  render(<EventDesk data={data} search={search} load={opts.load ?? 'ready'} phone={opts.phone ?? false} />).container;
function text(el: Element | null | undefined): string {
  if (!el) return '';
  const words: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) words.push(n.textContent ?? '');
  return words.join(' ').replace(/\s+/g, ' ').trim();
}
/** The sentence as it reads, whitespace collapsed (for copy that has figures inside it). */
const plain = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const rowOf = (c: Element, name: string) => within(c as HTMLElement).getAllByRole('row').find((r) => r.querySelector('.ch-tour-desk-ct__n')?.textContent?.startsWith(name)) as HTMLElement;
const dialog = () => document.querySelector('dialog[open]') as HTMLElement | null;

describe('Event desk, Who counted figures', () => {
  it('every number column is tabular, the right-aligned "Rounds counted" and the team’s par included', () => {
    const c = draw(oak, tab('counted'));
    const counted = [...c.querySelectorAll('.ch-tour-desk-ct__cnt')];
    expect(counted.length).toBeGreaterThan(2);
    // "1/3" under "3/3": with proportional figures the 1 is narrower and the column's digits do not line up.
    for (const cell of [...counted, ...c.querySelectorAll('.ch-tour-desk-ct__tot, .ch-tour-desk-ct__fin')]) expect(cell.classList.contains('ch-num')).toBe(true);
  });
});

describe('Event desk, desktop', () => {
  it('opens with the event, its result and the state of its numbers', () => {
    const c = draw(oak, tab('overview'));
    expect(c.querySelector('h1')?.textContent).toBe('Oakmont Fall Classic');
    const head = c.querySelector('.ch-tour-head') as HTMLElement;
    expect(text(head)).toContain('Oct 5 – 7, 2026 · Oakmont CC · Blue tees');
    // #2928: the facts are one meta line with one state chip (Official, not Completed beside it); shot-data coverage
    // moved to the Holes tab (desk-head.test.tsx pins it there).
    expect(text(head)).toContain('54 holes · stroke play · 5 count 4');
    expect(text(head)).not.toContain('each round');
    expect(text(head)).toContain('Official');
    expect(text(head)).not.toContain('Completed');
    expect(text(head)).not.toContain('with shot data');
    expect(head.querySelectorAll('.ch-tour-desk-meta .ch-badge, .ch-tour-desk-meta .ch-trust')).toHaveLength(1);
    const res = c.querySelector('.ch-tour-desk-res') as HTMLElement;
    expect(text(res)).toBe('858 −6 3 of 14 teams');
    expect(res.querySelector('.ch-tour-under')?.textContent).toBe('−6');
    expect(within(head).getByRole('link', { name: /Official results/ })).toHaveAttribute('href', 'https://results.example.org/e33');
    expect(within(c as HTMLElement).getByRole('link', { name: 'Tournaments' })).toHaveAttribute('href', '/golf/dashboard/tournaments');
  });

  it('keeps one primary action, the next thing to do: Compare once the event is a result', () => {
    const c = draw(oak, tab('overview'));
    const primaries = c.querySelectorAll('.ch-btn--primary');
    expect(primaries).toHaveLength(1);
    expect(primaries[0]?.textContent).toBe('Compare');
    fireEvent.click(primaries[0]!);
    expect(replace).toHaveBeenCalledWith('/golf/dashboard/tournaments/e33?tab=compare', { scroll: false });
  });

  it('draws who counted: every score, NC where it did not count, the team under the lineup, individuals apart', () => {
    const c = draw(oak, tab('overview'));
    const table = c.querySelector('[role="table"][aria-label="Who counted"]') as HTMLElement;
    const jonah = rowOf(table, 'Jonah Okafor');
    expect(Array.from(jonah.querySelectorAll('[role="cell"]')).map((x) => text(x))).toEqual(['Jonah Okafor Sophomore', '75 NC', '76 NC', '69', '220', '1/3']);
    expect(jonah.querySelector('.ch-avatar')?.getAttribute('data-mark')).toBe('JO');
    const sofia = rowOf(table, 'Sofia Alvarez');
    expect(Array.from(sofia.querySelectorAll('[role="cell"]')).map((x) => text(x)).slice(1, 4)).toEqual(['72', '71', '74 NC']);
    const team = rowOf(table, 'Team');
    expect(Array.from(team.querySelectorAll('[role="cell"]')).map((x) => text(x))).toEqual(['Team · lowest 4 each round', '287', '286', '285', '858 −6', 'Par 864']);
    const priya = rowOf(table, 'Priya Natarajan');
    expect(text(priya)).toContain('Individual entry · not in team score');
    expect(Array.from(priya.querySelectorAll('[role="cell"]')).map((x) => text(x)).slice(-2)).toEqual(['223', '— Not counted']);
    // The individual comes after the team row, never inside the team’s score.
    const order = within(table).getAllByRole('row').map((r) => r.querySelector('.ch-tour-desk-ct__n')?.textContent ?? '');
    expect(order.indexOf('Team · lowest 4 each round')).toBeLessThan(order.indexOf('Priya Natarajan'));
    expect(text(c.querySelector('.ch-tour-desk-key'))).toContain('Team totals use whole-round scores, never best holes');
  });

  it('says in words how a score counted, and whether it has shot data, on the key', () => {
    const c = draw(oak, tab('overview'));
    const key = within(c as HTMLElement).getByRole('button', { name: /Jonah Okafor round 3: 69, counted\. Open the evidence/ });
    expect(key).not.toHaveClass('no-shot');
    const nc = within(c as HTMLElement).getByRole('button', { name: /Jonah Okafor round 1: 75, not counted, scorecard only/ });
    expect(nc).toHaveClass('is-nc');
    expect(nc).toHaveClass('no-shot');
  });

  it('lists the findings, and a finding’s link opens its tab on its round', () => {
    const c = draw(oak, tab('overview'));
    const cards = c.querySelectorAll('.ch-tour-desk-fc');
    expect(cards).toHaveLength(3);
    expect(text(cards[0])).toContain('Round 3 · 285');
    expect(cards[0]?.querySelector('.ch-badge')).toHaveClass('ch-badge--positive');
    expect(cards[1]?.querySelector('.ch-badge')).toHaveClass('ch-badge--warning');
    fireEvent.click(within(cards[0] as HTMLElement).getByRole('button', { name: /See round 3 holes/ }));
    expect(replace).toHaveBeenCalledWith('/golf/dashboard/tournaments/e33?tab=holes&round=3', { scroll: false });
    expect(c.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Holes');
    expect(c.querySelector('[aria-label="Hole-by-hole scores, round 3"]')).not.toBeNull();
  });

  it('moves between sections with real tabs, and arrows move them', () => {
    const c = draw(oak, tab('overview'));
    const tabs = within(c.querySelector('[role="tablist"]') as HTMLElement).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Overview', 'Who counted', 'Holes', 'Compare', 'Review3']);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    expect(tabs[1]).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(replace).toHaveBeenCalledWith('/golf/dashboard/tournaments/e33?tab=counted', { scroll: false });
    expect(c.querySelector('[role="tabpanel"]')).toHaveAttribute('aria-labelledby', 'ch-tour-desk-tab-counted');
  });

  it('narrows Who counted to one round and says who made the count', () => {
    const c = draw(oak, tab('counted', { round: 3 }));
    const table = c.querySelector('[role="table"][aria-label="Who counted in round 3"]') as HTMLElement;
    expect(rowOf(table, 'Jonah Okafor').textContent).toContain('Counted');
    expect(text(rowOf(table, 'Sofia Alvarez'))).toContain('Not counted');
    expect(text(rowOf(table, 'Priya Natarajan'))).toContain('Individual, not in the team score');
    expect(plain(c.querySelector('.ch-tour-desk-note'))).toContain('Round 3: the lowest 4 of 5 whole-round scores counted for 285 (−3).');
    // The round switch is the URL: a press keeps the tab and sets the round.
    fireEvent.click(within(within(c as HTMLElement).getByRole('radiogroup', { name: 'Round' })).getByRole('radio', { name: 'Round 2' }));
    expect(replace).toHaveBeenCalledWith('/golf/dashboard/tournaments/e33?tab=counted&round=2', { scroll: false });
  });

  it('lists players flat by their own total when asked', () => {
    const c = draw(oak, tab('counted', { view: 'players' }));
    const names = within(c.querySelector('[role="table"]') as HTMLElement).getAllByRole('row').slice(1).map((r) => r.querySelector('.ch-tour-desk-ct__n')?.textContent);
    expect(names).toEqual(['Theo Marchetti', 'Ava Lindqvist', 'Eli Brandt', 'Sofia Alvarez', 'Jonah Okafor', 'Priya Natarajan']);
    expect(text(c.querySelector('[role="table"]'))).not.toContain('Team · lowest');
  });

  it('opens a score’s evidence: the formula, the round’s lineup scores, and the card', () => {
    const c = draw(oak, tab('overview'));
    fireEvent.click(within(c as HTMLElement).getByRole('button', { name: /Jonah Okafor round 3: 69/ }));
    const d = dialog() as HTMLElement;
    expect(d).not.toBeNull();
    expect(text(d.querySelector('h2'))).toBe('Jonah Okafor · round 3');
    expect(text(d)).toContain('The team’s round is the lowest 4 of 5 whole-round scores.');
    const figs = text(d.querySelector('.ch-tour-desk-ev__fig'));
    expect(figs).toContain('69 (−3)');
    expect(figs).toContain('5 lineup scores in round 3');
    expect(figs).toContain('Used 4 of 5');
    const rounds = Array.from(d.querySelectorAll('.ch-tour-desk-ev__list li')).map((li) => text(li));
    expect(rounds[0]).toBe('Oct 7 Jonah Okafor Counted 69');
    expect(rounds[rounds.length - 1]).toBe('Oct 7 Sofia Alvarez Not counted 74');
    const card = d.querySelector('.ch-tour-desk-ev__card') as HTMLElement;
    expect(text(card.querySelector('h3'))).toBe('Jonah Okafor · round 3 Oakmont CC · Blue tees');
    expect(card.querySelectorAll('.ch-score').length).toBe(18);
    expect(text(card.querySelector('p'))).toContain('69 (−3)');
    fireEvent.click(within(d).getByRole('button', { name: 'Close' }));
    expect(dialog()).toBeNull();
  });
});

describe('Event desk, review and compare tabs', () => {
  it('embeds the review in its tab, with the same layers and notes and no second page head', () => {
    const c = draw(oak, tab('review'));
    expect(c.querySelectorAll('main')).toHaveLength(1);
    expect(c.querySelectorAll('h1')).toHaveLength(1);
    const panel = c.querySelector('[role="tabpanel"]') as HTMLElement;
    expect(panel.querySelectorAll('.ch-tour-rev-layer')).toHaveLength(3);
    expect(panel.querySelectorAll('.ch-tour-rev-note')).toHaveLength(3);
    expect(c.querySelector('[data-ch-code="CH-16301"]')).toBeNull();
  });

  it('opens the comparison with this event preset from its tab, and the previous edition when there is one', () => {
    const c = draw(oak, tab('compare'));
    expect(within(c as HTMLElement).getByRole('link', { name: 'Compare Oakmont' })).toHaveAttribute('href', '/golf/dashboard/tournaments/compare?event=e33');
    cleanup();
    const prev = draw({ ...oak, previous: { eventId: 'e22', name: 'Holly Ridge Classic 2025' } }, tab('compare'));
    expect(within(prev as HTMLElement).getByRole('link', { name: 'Holly Ridge Classic 2025' })).toHaveAttribute('href', '/golf/dashboard/tournaments/e22');
    // One from before the rounds Compare reads would open an empty side: it is only a link to itself.
    const old = draw({ ...oak, previous: { eventId: 'e12', name: 'Holly Ridge Classic 2022', beforePool: true } }, tab('compare'));
    expect(within(old as HTMLElement).getByRole('link', { name: 'Holly Ridge Classic 2022' })).toBeInTheDocument();
    expect(within(old as HTMLElement).queryByRole('link', { name: /^Compare with/ })).toBeNull();
    // Against the previous edition: both sides are set in the address, as the comparison writes them itself.
    const against = new URL((within(prev as HTMLElement).getByRole('link', { name: 'Compare with Holly Ridge Classic 2025' }) as HTMLAnchorElement).href).searchParams;
    expect([against.get('event'), parseScope(against.get('a'))?.context, parseScope(against.get('b'))?.context]).toEqual(['e33', { kind: 'event', id: 'e33', rounds: null }, { kind: 'event', id: 'e22', rounds: null }]);
  });

  it('while a round is live it re-reads itself, says when it last updated, and says when it can’t; finished, it is still', () => {
    vi.useFakeTimers();
    try {
      const live = tourFixture('live').desks.e34!;
      const c = draw(live, tab('overview'));
      const stamp = () => c.querySelector('[data-ch-live-asof]')?.textContent;
      expect(stamp()).toMatch(/^Updated \d{1,2}:\d{2} [AP]M ET · every 30 seconds$/);
      act(() => void vi.advanceTimersByTime(LIVE_REFRESH_MS + 1));
      expect(router.refresh).toHaveBeenCalledTimes(1);
      act(() => void vi.advanceTimersByTime(LIVE_REFRESH_MS * 3));
      expect(stamp()).toContain('Can’t update, retrying');
      cleanup();
      router.refresh.mockClear();
      expect(draw(oak, tab('overview')).querySelector('[data-ch-live-asof]')).toBeNull();
      cleanup();
      // Begun, but nobody is out: between rounds, or left open after its last day.
      for (const event of [{ ...live.event, rounds: live.event.rounds.map((r) => (r.status === 'live' ? { ...r, status: 'final' as const } : r)) }, { ...live.event, show: 'needs_closing' as const }]) {
        expect(draw({ ...live, event }, tab('overview')).querySelector('[data-ch-live-asof]')).toBeNull();
        cleanup();
      }
      act(() => void vi.advanceTimersByTime(LIVE_REFRESH_MS * 2));
      expect(router.refresh).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('CH-16223: says the trip did not load, never that there is none', () => {
    const c = draw({ ...oak, travel: null, errors: { travel: true } }, tab('overview'));
    expect(c.querySelector('[data-ch-code="CH-16223"]')?.textContent).toContain('The trip didn’t load');
  });

  it('shows a Live tab only while the event is live, and it opens the live page', () => {
    const live = tourFixture('live').desks.e34!;
    const c = draw(live, tab('live'));
    // An old link to the tab lands on Overview: the section only said that a live page exists.
    expect(within(c as HTMLElement).getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(within(c as HTMLElement).getByRole('tab', { name: 'Live' }));
    expect(push).toHaveBeenCalledWith('/golf/dashboard/tournaments/e34/live');
    expect(within(c.querySelector('[role="tablist"]') as HTMLElement).getAllByRole('tab').map((t) => t.textContent?.replace(/\d+$/, ''))).toEqual(['Overview', 'Live', 'Who counted', 'Holes', 'Compare', 'Review']);
    expect(within(c as HTMLElement).getAllByRole('link', { name: 'Follow live' })[0]).toHaveAttribute('href', '/golf/dashboard/tournaments/e34/live');
    expect(c.querySelectorAll('.ch-btn--primary')).toHaveLength(1);
    cleanup();
    expect(within(draw(oak, tab('live')).querySelector('[role="tablist"]') as HTMLElement).queryByRole('tab', { name: 'Live' })).toBeNull();
  });
});

describe('Event desk, holes', () => {
  it('draws a round’s holes with the team’s average against par and the three costliest holes marked', () => {
    const c = draw(oak, tab('holes', { round: 3 }));
    const grid = c.querySelector('[role="table"][aria-label="Hole-by-hole scores, round 3"]') as HTMLElement;
    const rows = within(grid).getAllByRole('row');
    expect(text(rows[0])).toBe('Hole 1 2 3 4 5 6 7 8 9 Out 10 11 12 13 14 15 16 17 18 In Tot');
    expect(text(rows[1])).toBe('Par 4 4 3 4 5 4 3 4 5 36 4 4 3 5 4 4 3 4 5 36 72');
    // Six cards: five lineup and one individual; the last row is the team’s own.
    expect(rows).toHaveLength(2 + 6 + 1);
    const jonah = rows.find((r) => r.textContent?.includes('Jonah')) as HTMLElement;
    const sums = Array.from(jonah.querySelectorAll('.ch-tour-desk-hg__tot')).map((x) => Number(x.textContent));
    // Out, In and the round: the nines add up to the 69 Jonah posted.
    expect(sums).toHaveLength(3);
    expect(sums[2]).toBe(69);
    expect(sums[0]! + sums[1]!).toBe(69);
    expect(rows[rows.length - 1]?.querySelectorAll('.ch-tour-desk-heat.is-worst').length).toBeLessThanOrEqual(3);
    expect(c.querySelectorAll('.ch-tour-desk-heat.is-worst').length).toBeGreaterThan(0);
    expect(plain(c.querySelector('.ch-tour-desk-note'))).toMatch(/^Highlighted: the \d+ holes? that cost the team most in round 3, averaged over the 5 team players\./);
    expect(grid.querySelectorAll('.ch-tour-under').length).toBeGreaterThan(0);
  });

  it('switches to scores (the kit’s marks) and to counting (grouped), keeping the URL in step', () => {
    const c = draw(oak, tab('holes', { round: 3 }));
    expect(c.querySelectorAll('.ch-score').length).toBe(0);
    fireEvent.click(within(c as HTMLElement).getByRole('radio', { name: 'Scores' }));
    expect(replace).toHaveBeenCalledWith('/golf/dashboard/tournaments/e33?tab=holes&round=3&holes=scores', { scroll: false });
    expect(c.querySelectorAll('.ch-score').length).toBeGreaterThan(0);
    fireEvent.click(within(c as HTMLElement).getByRole('radio', { name: 'Counting' }));
    const groups = Array.from(c.querySelectorAll('.ch-tour-desk-hg__group')).map((g) => g.textContent);
    expect(groups).toEqual(['Counted', 'Not counted', 'Individuals']);
  });

  it('opens a hole’s evidence from the cell', () => {
    const c = draw(oak, tab('holes', { round: 3 }));
    const cell = within(c as HTMLElement).getAllByRole('button', { name: /^Jonah Okafor hole 13:/ })[0]!;
    fireEvent.click(cell);
    expect(text(dialog()?.querySelector('h2'))).toBe('Jonah Okafor · round 3');
  });
});

describe('Event desk, a disqualification under review (owner rule 2026-10-28)', () => {
  /** Oakmont through the loaders' shaper, with Theo's round-1 70 (a counting score) marked "DQ?". */
  const raw = rowsOf(oak.event);
  raw.playerRounds = raw.playerRounds.map((p) => (p.player_id === 'theo' && p.round_event_id === 'e33-r1' ? { ...p, status: 'dq_pending' as const } : p));
  const pending: ChTourDeskData = { ...oak, event: shapeEvent(raw, '2026-10-14T16:00:00.000Z') };

  for (const phone of [false, true]) {
    it(`leaves the provisional DQ out of the team score and keeps it marked DQ? (${phone ? 'phone' : 'desktop'})`, () => {
      const c = draw(pending, tab('overview'), { phone });
      const table = c.querySelector('[role="table"][aria-label="Who counted"]') as HTMLElement;
      // The team total is what it is if the DQ stands: Jonah's 75 counts in Theo's place (287 to 292, 858 to 863).
      expect(text(rowOf(table, 'Team'))).toContain('292');
      expect(text(rowOf(table, 'Team'))).toContain('863 −1');
      expect(text(c.querySelector('.ch-tour-desk-res'))).toContain('863 −1');
      expect(text(rowOf(table, 'Theo')).split(' ')).toContain('DQ?');
      within(c as HTMLElement).getByRole('button', { name: /Theo \S+ round 1: DQ\?, disqualification pending, not counted/ });
    });
  }
});

describe('Event desk, phone', () => {
  it('draws the result, the sections as a scroller, and who counted in the board’s narrow columns', () => {
    const c = draw(oak, tab('overview'), { phone: true });
    expect(c.querySelector('.ch-tour')).toHaveClass('is-phone');
    expect(text(c.querySelector('.ch-tour-desk-res'))).toBe('858 −6 3 of 14 teams');
    const table = c.querySelector('[role="table"][aria-label="Who counted"]') as HTMLElement;
    const jonah = rowOf(table, 'Jonah');
    expect(Array.from(jonah.querySelectorAll('[role="cell"]')).map((x) => text(x))).toEqual(['Jonah 1/3 counted', '75 NC', '76 NC', '69', '220']);
    expect(text(rowOf(table, 'Priya'))).toContain('Individual');
    expect(text(rowOf(table, 'Team'))).toContain('858 −6');
    expect(c.querySelectorAll('.ch-btn--primary')).toHaveLength(1);
    // The sections are the one toggle (#2918) inside the scroller, not a hand-built tab row.
    expect(c.querySelector('[role="tablist"]')).toHaveClass('ch-seg');
    expect(c.querySelector('[role="tablist"]')?.parentElement).toHaveClass('ch-hscroll');
  });

  it('scrolls the hole grid sideways inside a focusable region and says so', () => {
    const c = draw(oak, tab('holes', { round: 3 }), { phone: true });
    const grid = c.querySelector('[role="table"][aria-label="Hole-by-hole scores, round 3"]') as HTMLElement;
    expect(grid).toHaveAttribute('tabindex', '0');
    expect(text(c.querySelector('.ch-tour-desk-hg'))).toContain('Swipe the grid sideways. The page itself doesn’t scroll sideways.');
    expect(within(c as HTMLElement).getByRole('radio', { name: 'R3' })).toBeInTheDocument();
  });
});

describe.each([
  ['desktop', false],
  ['phone', true],
] as const)('Event desk states, %s', (_, phone) => {
  it('draws the loading state busy at its final geometry (CH-16401)', () => {
    const c = draw(oak, tab('overview'), { load: 'loading', phone });
    const main = c.querySelector('[data-ch-tour-view="desk"]');
    expect(main).toHaveAttribute('data-ch-code', 'CH-16401');
    expect(main).toHaveAttribute('aria-busy', 'true');
    expect(c.querySelector('h1')).toBeNull();
  });

  it('draws the page failure with the event’s name (CH-16201)', () => {
    const c = draw(oak, tab('overview'), { load: 'failed', phone });
    expect(c.querySelector('[data-ch-code="CH-16201"]')).toHaveAttribute('role', 'alert');
    expect(c.querySelector('h1')?.textContent).toBe('Oakmont Fall Classic');
  });

  it('names a failed scorecards read in the Holes tab and keeps team scores (CH-16220)', () => {
    const partial = tourFixture('partial').desks.e33!;
    const c = draw(partial, tab('holes'), { phone });
    const notice = c.querySelector('[data-ch-code="CH-16220"]') as HTMLElement;
    expect(notice).toHaveAttribute('role', 'alert');
    expect(text(notice)).toContain('The scorecards didn’t load');
    expect(c.querySelector('[data-ch-code="CH-16321"]')).toBeNull();
  });

  it('names a failed field read without hiding the scores (CH-16221)', () => {
    const partial = tourFixture('partial').desks.e33!;
    const c = draw(partial, tab('overview'), { phone });
    expect(text(c.querySelector('[data-ch-code="CH-16221"]'))).toContain('The field didn’t load');
    expect(c.querySelector('[role="table"]')).not.toBeNull();
  });

  it('names a failed rounds read instead of drawing a table of nothing (CH-16222)', () => {
    const c = draw({ ...oak, errors: { rounds: true } }, tab('overview'), { phone });
    expect(text(c.querySelector('[data-ch-code="CH-16222"]'))).toContain('The rounds didn’t load');
    expect(c.querySelector('[role="table"]')).toBeNull();
  });

  it('opens the edit form from the event page (TRN-C13)', () => {
    const c = draw(fixture.desks.e34!, tab('overview'), { phone });
    // On a phone it is one tap further in, under More.
    if (phone) {
      fireEvent.click(within(c as HTMLElement).getByRole('button', { name: 'Tournament actions' }));
      expect(screen.getByRole('menuitem', { name: 'Edit event' })).toHaveAttribute('href', '/golf/dashboard/tournaments/e34/edit');
    } else expect(within(c as HTMLElement).getByRole('link', { name: 'Edit event' })).toHaveAttribute('href', '/golf/dashboard/tournaments/e34/edit');
  });

  it('says there are no scores yet for an event that has not been played, with where the lineup stands (CH-16320)', () => {
    const next = fixture.desks.e34!;
    // Overview opens on what is still to come, so the empty scores stand under Who counted alone.
    const over = draw(next, tab('overview'), { phone });
    expect(over.querySelector('[data-ch-code="CH-16320"]')).toBeNull();
    expect(text(over.querySelector('[aria-label="Time to go"]'))).toContain('Days to go');
    cleanup();
    const c = draw(next, tab('counted'), { phone });
    const empty = c.querySelector('[data-ch-code="CH-16320"]') as HTMLElement;
    expect(text(empty)).toContain('No scores yet');
    expect(text(empty)).toContain('Draft lineup · 4 of 5 set · locks Tue, Oct 20, 7:50 AM ET.');
    expect(text(empty)).toContain('Lineup from the Pinehurst qualifier · 4 of 5 set.');
    // The week’s action is the lineup, and it is the only primary.
    expect(c.querySelectorAll('.ch-btn--primary')).toHaveLength(1);
    expect(within(c as HTMLElement).getByRole('link', { name: 'Edit lineup' })).toHaveAttribute('href', '/golf/dashboard/tournaments/e34/lineup');
  });

  it('says there are no hole-by-hole scores when the ledger is empty (CH-16321)', () => {
    const c = draw({ ...oak, holes: null }, tab('holes'), { phone });
    expect(text(c.querySelector('[data-ch-code="CH-16321"]'))).toContain('No hole-by-hole scores yet');
  });

  it('names every course in the heading, and the official results link under the title or in its keys', () => {
    const two = { ...oak, event: { ...oak.event, courseIds: [...oak.event.courseIds, 'second'] }, courses: { ...oak.courses, second: { ...oak.courses[oak.event.courseIds[0]!]!, id: 'second', name: 'Second Course' } } };
    const c = draw(two, tab('overview'), { phone });
    expect(text(c.querySelector('.ch-intro__eyebrow, .ch-tour-head__k'))).toMatch(/Oakmont CC · Second Course$/);
    expect(within(c as HTMLElement).getByRole('link', { name: 'Official results' })).toHaveAttribute('href', oak.event.resultsUrl);
    cleanup();
    const none = draw({ ...oak, event: { ...oak.event, resultsUrl: null } }, tab('overview'), { phone });
    expect(within(none as HTMLElement).queryByRole('link', { name: 'Official results' })).toBeNull();
  });

  it('writes no exclamation mark and no straight apostrophe', () => {
    for (const data of [oak, fixture.desks.e34!, tourFixture('partial').desks.e33!, tourFixture('provisional').desks.e33!]) {
      for (const t of ['overview', 'counted', 'holes', 'compare', 'review'] as const) {
        const out = text(draw(data, tab(t), { phone }));
        expect(out).not.toMatch(/[!']/);
        cleanup();
      }
    }
  });
});

describe('the event’s trip (TRN-C19)', () => {
  const href = '/golf/dashboard/team-hub?tab=travel&trip=it-pinehurst';
  for (const phone of [true, false]) {
    it(`is one row that opens it in Team Hub (${phone ? 'phone' : 'desktop'})`, () => {
      const c = draw(fixture.desks.e34!, tab('overview'), { phone });
      const row = within(c as HTMLElement).getByRole('link', { name: /Pinehurst Intercollegiate/ });
      expect(row).toHaveAttribute('href', href);
      expect(row.textContent).toContain('Pinehurst, NC');
    });
  }

  it('draws nothing for an event with no trip', () => {
    const c = draw({ ...fixture.desks.e34!, travel: null }, tab('overview'));
    expect(c.querySelector('[data-ctl="CTL-P016-164"]')).toBeNull();
  });
});
