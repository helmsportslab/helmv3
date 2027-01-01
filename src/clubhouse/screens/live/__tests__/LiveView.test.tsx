// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/live' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../../../shell/phone-chrome', () => ({ PhoneTop: ({ title }: { title: React.ReactNode }) => <header>{title}</header> }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_LIVE, PREVIEW_LIVE_EMPTY, PREVIEW_LIVE_FAILED, PREVIEW_LIVE_NOW, PREVIEW_LIVE_ONE } from '../../../preview/fixtures-live';
import { LiveDenied, LiveNoTeam, LiveView } from '../LiveView';
import type { LiveSnapshot } from '../../../live/model';

const view = (initial: LiveSnapshot) => render(<LiveView initial={initial} frozen now={PREVIEW_LIVE_NOW} />);

beforeEach(() => {
  phone.on = false;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
  try {
    window.localStorage.clear();
  } catch {
    // Storage can be blocked; the test then starts from the page's own defaults.
  }
});
afterEach(cleanup);

describe('the live view', () => {
  it('groups lanes: on the course, finished today, and not heard from, each with its count', () => {
    view(PREVIEW_LIVE);
    expect(screen.getByRole('heading', { name: 'On the course · 5' }).closest('section')!.getAttribute('data-ch-code')).toBe('CH-16612');
    expect(screen.getByRole('heading', { name: 'Finished today · 1' }).closest('section')!.getAttribute('data-ch-code')).toBe('CH-16613');
    expect(screen.getByRole('heading', { name: 'Not heard from · 1' }).closest('section')!.getAttribute('data-ch-code')).toBe('CH-16614');
    const quiet = screen.getByRole('heading', { name: 'Not heard from · 1' }).closest('section')!;
    expect(within(quiet).getByText('Noor Haddad')).toBeTruthy();
  });

  it('sorts the group by to-par, best on top', () => {
    view(PREVIEW_LIVE);
    const section = screen.getByRole('heading', { name: 'On the course · 5' }).closest('section')!;
    const names = [...section.querySelectorAll('.ch-lv-name')].map((n) => n.textContent);
    expect(names[0]).toBe('Priya Shah');
    expect(names.indexOf('Mateo Lind')).toBe(names.length - 1);
  });

  it('shows the filter only while two round types have lanes, and only the types that do', () => {
    view(PREVIEW_LIVE);
    const seg = screen.getByRole('radiogroup', { name: 'Round type' });
    expect(within(seg).getAllByRole('radio').map((r) => r.textContent)).toEqual(['All', 'Qualifier', 'Practice']);
    cleanup();
    view(PREVIEW_LIVE_ONE);
    expect(screen.queryByRole('radiogroup', { name: 'Round type' })).toBeNull();
  });

  it('filters to one round type', async () => {
    view(PREVIEW_LIVE);
    await userEvent.click(screen.getByRole('radio', { name: 'Practice' }));
    expect(screen.getAllByText('Jonah Okafor').length).toBeGreaterThan(0);
    expect(screen.queryByText('Sofia Reyes')).toBeNull();
  });

  it('remembers the sort on this device', async () => {
    const { unmount } = view(PREVIEW_LIVE);
    await userEvent.click(screen.getByRole('button', { name: /Sort: To par/ }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Name' }));
    expect(window.localStorage.getItem('ch.live.sort')).toBe('name');
    unmount();
    view(PREVIEW_LIVE);
    expect(await screen.findByRole('button', { name: /Sort: Name/ })).toBeTruthy();
  });

  it('hides the sort for a single lane', () => {
    view(PREVIEW_LIVE_ONE);
    expect(screen.queryByRole('button', { name: /Sort:/ })).toBeNull();
  });

  // 1 Jan (Nick, "more brass, more detail, more intention"): most days nobody is out, so this is the page's usual face. It was
  // the shared empty card; it is the board itself now, eighteen holes with no scores and the first tee ringed. Copy unchanged.
  it('says nobody is out when nobody is (CH-16619), on an empty board of eighteen holes, and draws no groups', () => {
    const { container } = view(PREVIEW_LIVE_EMPTY);
    const empty = container.querySelector('[data-ch-code="CH-16619"]')!;
    expect(empty.classList.contains('ch-lv-board')).toBe(true);
    expect(empty.querySelector('h2')!.textContent).toBe('No one is on the course right now');
    expect(empty.querySelector('.ch-lv-rest__body')!.textContent).toBe('Qualifier and tournament rounds show here as soon as a player starts one, and practice rounds a player shares with coaches.');
    const holes = empty.querySelector('.ch-lv-rest__holes')!;
    expect(holes.getAttribute('aria-hidden')).toBe('true');
    expect(holes.textContent).toBe(Array.from({ length: 18 }, (_, i) => i + 1).join(''));
    expect(within(empty as HTMLElement).getByRole('link', { name: 'See finished rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
    expect(container.querySelector('.ch-lv-group')).toBeNull();
  });

  it('keeps what loaded and offers Try again when the first read failed (CH-16604)', () => {
    const { container } = view(PREVIEW_LIVE_FAILED);
    expect(container.querySelector('[data-ch-code="CH-16604"]')!.textContent).toContain('Can’t refresh right now');
    expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
  });

  it('on a desk the chip follows the page when the first read failed: its words, no Connecting, one Try again', () => {
    const { container } = view(PREVIEW_LIVE_FAILED);
    const chip = container.querySelector('.ch-lv-head .ch-lv-chip')!;
    expect(chip.textContent).toBe('Can’t refresh right now');
    expect(chip.getAttribute('data-feed')).toBe('failed');
    expect(container.querySelector('[data-ch-code="CH-16604"]')!.textContent).toContain(chip.textContent);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });

  it('says Live is not theirs to read, with the way back to Home (CH-16609, GAP-S-12)', () => {
    const { container } = render(<LiveDenied />);
    const state = container.querySelector('[data-ch-code="CH-16609"]')!;
    expect(state.textContent).toContain('Live isn’t available for this team');
    expect(within(state as HTMLElement).getByRole('link', { name: /Back to Home/ }).getAttribute('href')).toBe('/golf/dashboard');
  });

  it('loads in the desk’s own boxes: the head, the tools and the groups of lanes (GAP-S-32)', async () => {
    const Loading = (await import('@/app/golf/(dashboard)/dashboard/live/loading')).default;
    const { container } = render(<Loading />);
    const main = container.querySelector('main.ch-lv.ch-lv--desk')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.querySelector('.ch-lv-head')).not.toBeNull();
    expect(main.querySelector('.ch-lv-tools')).not.toBeNull();
    // One group of lanes and the panel, both in the loaded page's cards; nothing nobody knows yet (how many, who has finished).
    expect(main.querySelectorAll('.ch-lv-groups > .ch-lv-group.ch-tile .ch-lv-lane')).toHaveLength(4);
    expect(main.querySelector('.ch-lv-board')).not.toBeNull();
    expect([...main.querySelectorAll('.ch-lv-panel .ch-tile__title')].map((t) => t.textContent)).toEqual(['Worth a look', 'Last scores']);
    expect(main.textContent).not.toMatch(/On the course|Finished/);
    expect(main.querySelector('[data-ch-large-title]')).toBeNull();
  });

  it('draws the shared "not on a team" state for a coach with no team (CH-16609, GAP-S-12)', () => {
    const { container } = render(<LiveNoTeam />);
    const state = container.querySelector('[data-ch-code="CH-16609"]')!;
    expect(state).not.toBeNull();
    expect(state.textContent).toContain('Once your team is set up, the players out on the course show here.');
    expect(state.textContent).not.toContain('Live isn’t available');
  });

  it('walks the lanes with the arrow keys as one tab stop, and Enter opens the player in the panel', async () => {
    const { container } = view(PREVIEW_LIVE);
    const rows = [...container.querySelectorAll<HTMLElement>('.ch-lv-hit')];
    expect(rows.filter((r) => r.tabIndex === 0)).toHaveLength(1);
    rows[0]!.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(rows[1]);
    await userEvent.keyboard('{End}');
    expect(document.activeElement).toBe(rows.at(-1));
    await userEvent.keyboard('{Home}{Enter}');
    expect(container.querySelector('.ch-lv-panel h2')!.textContent).toBe(rows[0]!.closest('li')!.querySelector('.ch-lv-name')!.textContent);
  });

  it('Escape clears the selection and puts focus back on the lane', async () => {
    const { container } = view(PREVIEW_LIVE);
    const first = container.querySelector<HTMLElement>('.ch-lv-hit')!;
    first.focus();
    await userEvent.keyboard('{Enter}');
    expect(container.querySelector('.ch-lv-panel h2')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await vi.waitFor(() => expect(document.activeElement).toBe(first));
    expect(container.querySelector('.ch-lv-panel .ch-lv-side > section')!.getAttribute('data-ch-code')).toBe('CH-16624');
  });

  it('shows where everyone is on the course (CH-16618), whether or not a round is open beside it', () => {
    const { container } = view(PREVIEW_LIVE);
    expect(container.querySelector('[data-ch-code="CH-16618"]')!.getAttribute('aria-label')).toBe('Where everyone is');
    expect(container.querySelectorAll('.ch-lv-ribbon__token').length).toBeGreaterThan(3);
  });

  it('on a phone it is a pushed screen with sheets, not a panel', () => {
    phone.on = true;
    const { container } = view(PREVIEW_LIVE);
    expect(container.querySelector('.ch-lv--phone')).toBeTruthy();
    expect(container.querySelector('.ch-lv-panel')).toBeNull();
    expect(container.querySelector('[data-ch-code="CH-16610"]')!.textContent).toBe('Live');
  });
});
