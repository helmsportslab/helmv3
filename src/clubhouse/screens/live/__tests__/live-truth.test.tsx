// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: nav.replace, refresh: vi.fn(), back: nav.back }), usePathname: () => '/golf/dashboard/live' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../../../shell/phone-chrome', () => ({ PhoneTop: ({ title, back }: { title: React.ReactNode; back: { label: string; onBack: () => void } }) => (
    <header>
      <button onClick={back.onBack}>{back.label}</button>
      {title}
    </header>
  ) }));

import '../../../__tests__/dialog-polyfill';
import { LIVE_ROUTE } from '../../../live/copy';
import type { LiveLane, LiveSnapshot } from '../../../live/model';
import type { LiveScope } from '../../../live/scope';
import { PREVIEW_LIVE, PREVIEW_LIVE_EMPTY, PREVIEW_LIVE_EVENT, PREVIEW_LIVE_NOW, PREVIEW_LIVE_STARTS } from '../../../preview/fixtures-live';
import { LiveView } from '../LiveView';
import { CourseRibbon, LiveScorecard } from '../PlayerLiveSheet';

const SOFIA = PREVIEW_LIVE.lanes[0]!;
const HOUR = 60 * 60_000;
/** `count` players who all play hole 12 next. */
const onTwelve = (count: number): LiveLane[] =>
  ['Ana Diaz', 'Bea Cole', 'Cy Dunn', 'Dee East', 'Eve Ford', 'Fay Good'].slice(0, count).map((name, i) => ({ ...SOFIA, roundId: `r${i}`, playerId: `p${i}`, name, initials: name.split(' ').map((w) => w[0]).join('') }));
/** A nine played on the back: its holes keep their own numbers, 10 to 18. */
const backNine = (scores: number[]): LiveLane => {
  const holes = Array.from({ length: 9 }, (_, i) => ({ n: 10 + i, par: 4, yds: 400, score: scores[i] ?? null, at: null }));
  return { ...SOFIA, holesPlanned: 9, startPosition: 1, currentHole: 10 + scores.length, holes, thru: scores.length };
};
const view = (initial: LiveSnapshot, scope?: LiveScope) => render(<LiveView initial={initial} scope={scope} frozen now={PREVIEW_LIVE_NOW} />);

beforeEach(() => {
  phone.on = false;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as never;
});
afterEach(cleanup);

describe('where everyone is accounts for every player', () => {
  const twelve = (c: HTMLElement) => c.querySelector<HTMLElement>('.ch-lv-ribbon__hole[data-here]')!;

  it('draws all four of a foursome on one hole', () => {
    const { container } = render(<CourseRibbon lanes={onTwelve(4)} label="Where everyone is" />);
    expect([...twelve(container).querySelectorAll('.ch-lv-ribbon__token')].map((t) => t.textContent)).toEqual(['AD', 'BC', 'CD', 'DE']);
  });

  it('past four, says how many more', () => {
    const { container } = render(<CourseRibbon lanes={onTwelve(6)} label="Where everyone is" />);
    expect([...twelve(container).querySelectorAll('.ch-lv-ribbon__token')].map((t) => t.textContent)).toEqual(['AD', 'BC', 'CD', '+3']);
  });

  it('names every one of them to VoiceOver, by hole', () => {
    render(<CourseRibbon lanes={onTwelve(6)} label="Where everyone is" />);
    const group = screen.getByRole('group', { name: 'Where everyone is' });
    expect(within(group).getByText('Hole 12: Ana Diaz, Bea Cole, Cy Dunn, Dee East, Eve Ford, Fay Good')).toBeTruthy();
  });

  it('leaves out a player the list has dropped: not heard from for four hours', () => {
    const at = new Date(PREVIEW_LIVE_NOW - 5 * HOUR).toISOString();
    const gone = { ...SOFIA, roundId: 'gone', name: 'Gone Long', initials: 'GL', heardAt: at, lastHoleAt: at };
    const { container } = view({ ...PREVIEW_LIVE, lanes: [SOFIA, gone] });
    expect([...container.querySelectorAll('.ch-lv-ribbon__token')].map((t) => t.textContent)).toEqual(['SR']);
  });
});

describe('a round that is over has no place on the course', () => {
  it.each(['stopped', 'posted'] as const)('a %s round shows its card, and no hole being played', (phase) => {
    const { container } = view({ ...PREVIEW_LIVE, lanes: [{ ...SOFIA, phase, endedAt: new Date(PREVIEW_LIVE_NOW - 5 * 60_000).toISOString() }] }, { playerId: SOFIA.playerId });
    const panel = container.querySelector<HTMLElement>('.ch-lv-panel')!;
    expect(within(panel).getByRole('heading', { name: SOFIA.name })).toBeTruthy();
    expect(panel.querySelector('.ch-lv-sc')).not.toBeNull();
    expect(panel.querySelector('[data-ch-code="CH-16616"]')).toBeNull();
    expect(panel.querySelector('.ch-lv-ribbon')).toBeNull();
    // The round says it was stopped, as its row does; a posted one just reads F.
    expect(panel.querySelector('.ch-lv-figure__side')!.textContent).toBe(phase === 'stopped' ? `Stopped thru ${SOFIA.thru}` : 'F');
  });
});

describe('nine-hole rounds', () => {
  const numbers = (c: HTMLElement, sel: string) => [...c.querySelectorAll(sel)].map((n) => n.textContent);

  it('the strip draws the nine that is played', () => {
    const nine = PREVIEW_LIVE_STARTS.lanes.find((l) => l.holesPlanned === 9)!;
    const { container } = render(<CourseRibbon lanes={[nine]} label="Sam" />);
    expect(numbers(container, '.ch-lv-ribbon__hole > span:first-child')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  });

  it('a nine from the 10th shows its holes, scores and place', () => {
    const lane = backNine([4, 5, 3]);
    const card = render(<LiveScorecard lane={lane} />);
    expect(numbers(card.container, 'thead th[scope="col"]')).toEqual(['10', '11', '12', '13', '14', '15', '16', '17', '18', 'In']);
    expect(card.container.querySelectorAll('.ch-score--empty')).toHaveLength(6);
    const strip = render(<CourseRibbon lanes={[lane]} label="Sam" />);
    expect(strip.container.querySelectorAll('.ch-lv-ribbon__row')).toHaveLength(1);
    expect(strip.container.querySelector('[data-here] > span')!.textContent).toBe('13');
  });
});

describe('Out and In compare like with like', () => {
  /** The nine's total cells: par, then score. */
  const totals = (c: HTMLElement, i: number) => [...c.querySelectorAll('table')[i]!.querySelectorAll('tbody tr td:last-child')].map((n) => n.textContent);

  it('adds up par for the holes played while a nine is in progress', () => {
    // Sofia is through 11: the front is complete, two holes of the back are in (par 4 and 4, scored 3 and 4).
    const { container } = render(<LiveScorecard lane={SOFIA} />);
    expect(totals(container, 0)).toEqual(['36', '35']);
    expect(totals(container, 1)).toEqual(['8', '7']);
    expect(container.textContent).toContain('In adds up the 2 holes played');
  });

  it('a nine not started keeps its own par and no score', () => {
    const { container } = render(<LiveScorecard lane={{ ...SOFIA, holes: SOFIA.holes.map((h) => (h.n > 9 ? { ...h, score: null } : h)) }} />);
    expect(totals(container, 1)).toEqual(['36', '—No data']);
    expect(container.textContent).not.toContain('adds up');
  });
});

describe('a narrowed page says so', () => {
  const only = (id: string) => ({ ...PREVIEW_LIVE, lanes: PREVIEW_LIVE.lanes.filter((l) => l.playerId === id) });

  it.each([false, true])('names the player and has one tap to everyone (phone: %s)', (on) => {
    phone.on = on;
    const { container } = view(only(SOFIA.playerId), { playerId: SOFIA.playerId, label: 'Sofia Reyes' });
    const strip = container.querySelector<HTMLElement>('[data-ch-code="CH-16607"]')!;
    expect(strip.textContent).toContain('Showing Sofia Reyes only');
    expect(within(strip).getByRole('link', { name: 'Show everyone' }).getAttribute('href')).toBe(LIVE_ROUTE);
  });

  it('opens the player a link names, and closes again', () => {
    const { container } = view(only(SOFIA.playerId), { playerId: SOFIA.playerId, label: 'Sofia Reyes' });
    expect(within(container.querySelector<HTMLElement>('.ch-lv-panel')!).getByRole('heading', { name: 'Sofia Reyes' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close Sofia Reyes’s round' }));
    expect(container.querySelector('.ch-lv-panel [data-ch-code="CH-16618"]')).not.toBeNull();
  });

  it('opens the round the list shows, never one it has dropped', () => {
    const at = new Date(PREVIEW_LIVE_NOW - 5 * HOUR).toISOString();
    const left = { ...SOFIA, roundId: 'left-open', heardAt: at, lastHoleAt: at, startedAt: at, courseName: 'Yesterday Links' };
    const done = { ...SOFIA, roundId: 'today', phase: 'posted' as const, endedAt: SOFIA.heardAt, courseName: 'Today Links' };
    const { container } = view({ ...PREVIEW_LIVE, lanes: [left, done] }, { playerId: SOFIA.playerId, label: 'Sofia Reyes' });
    expect(container.querySelector('.ch-lv-panel__round')!.textContent).toContain('Today Links');
  });

  it('opens the next player when the link changes with the page open, and none for everyone', () => {
    const { container, rerender } = view(PREVIEW_LIVE);
    const mateo = PREVIEW_LIVE.lanes[1]!;
    rerender(<LiveView initial={only(mateo.playerId)} scope={{ playerId: mateo.playerId, label: mateo.name }} frozen now={PREVIEW_LIVE_NOW} />);
    expect(within(container.querySelector<HTMLElement>('.ch-lv-panel')!).getByRole('heading', { name: mateo.name })).toBeTruthy();
    rerender(<LiveView initial={{ ...PREVIEW_LIVE }} scope={{}} frozen now={PREVIEW_LIVE_NOW} />);
    expect(container.querySelector('.ch-lv-panel [data-ch-code="CH-16618"]')).not.toBeNull();
    expect(container.querySelector('[data-ch-code="CH-16607"]')).toBeNull();
  });

  it('a linked player who is not out never reads as nobody out', () => {
    const { container } = view(PREVIEW_LIVE_EMPTY, { playerId: 'p-none', label: 'Ana Diaz' });
    const empty = container.querySelector<HTMLElement>('[data-ch-code="CH-16608"]')!;
    expect(empty.querySelector('h2')!.textContent).toBe('No live round to show for Ana Diaz');
    expect(within(empty).getByRole('link', { name: 'Show everyone' }).getAttribute('href')).toBe(LIVE_ROUTE);
    expect(container.querySelector('[data-ch-code="CH-16619"]')).toBeNull();
    // One way out on the page, not two.
    expect(screen.getAllByRole('link', { name: 'Show everyone' })).toHaveLength(1);
  });

  it('says nothing on the whole page', () => {
    const { container } = view(PREVIEW_LIVE, {});
    expect(container.querySelector('[data-ch-code="CH-16607"]')).toBeNull();
  });
});

describe('a tournament that is being played', () => {
  it('is listed with the way to its own live page, as Home lists it', () => {
    view(PREVIEW_LIVE_EVENT);
    expect(screen.getByRole('link', { name: /Fall Invitational/ }).getAttribute('href')).toBe('/golf/dashboard/tournaments/tour-fall/live');
  });

  it('sits in the players’ column, so the panel stays beside it', () => {
    const { container } = view(PREVIEW_LIVE_EVENT);
    expect(container.querySelector('.ch-lv-split')!.children).toHaveLength(2);
  });

  it('is never “no one is on the course”', () => {
    const { container } = view({ ...PREVIEW_LIVE_EVENT, lanes: [] });
    expect(screen.getByRole('link', { name: /Fall Invitational/ })).toBeTruthy();
    expect(container.querySelector('[data-ch-code="CH-16619"]')).toBeNull();
  });
});

describe('a page narrowed to tournaments', () => {
  it.each([false, true])('says so beside a tracked tournament with no round here (phone: %s)', (on) => {
    phone.on = on;
    const { container } = view({ ...PREVIEW_LIVE_EVENT, lanes: [] }, { type: 'tournament' });
    expect(screen.getByRole('link', { name: /Fall Invitational/ })).toBeTruthy();
    expect(within(container.querySelector<HTMLElement>('[data-ch-code="CH-16607"]')!).getByRole('link', { name: 'Show everyone' })).toBeTruthy();
  });
});

describe('small words that were wrong', () => {
  it('the phone’s Home key goes Home, not to whichever page came before', () => {
    phone.on = true;
    window.history.pushState({}, '', '/golf/dashboard/rounds');
    view(PREVIEW_LIVE);
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(nav.back).not.toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith('/golf/dashboard');
  });

  it('the shortcut is in the desk’s menu only', async () => {
    phone.on = true;
    view(PREVIEW_LIVE);
    fireEvent.click(screen.getByRole('button', { name: /Sort:/ }));
    expect((await screen.findByRole('menuitem', { name: /Refresh now/ })).textContent).toBe('Refresh now');
    // The order is by when tracking began, which is not a tee time.
    expect(screen.getByRole('menuitemradio', { name: 'Start time' })).toBeTruthy();
  });

  it('the key says how the card draws a par: a plain number', () => {
    const { container } = view(PREVIEW_LIVE);
    fireEvent.click(container.querySelector('.ch-lv-hit')!);
    expect(container.querySelector('.ch-lv-read')!.textContent).toMatch(/plain number is par/);
  });
});
