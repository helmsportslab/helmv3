// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/live' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../../../shell/phone-chrome', () => ({ PhoneTop: ({ title }: { title: React.ReactNode }) => <header>{title}</header> }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_LIVE, PREVIEW_LIVE_EMPTY, PREVIEW_LIVE_FINISHED, PREVIEW_LIVE_NOW, PREVIEW_LIVE_ONE, PREVIEW_LIVE_QUALIFIERS, PREVIEW_LIVE_QUIET, PREVIEW_LIVE_STARTS } from '../../../preview/fixtures-live';
import type { LiveSnapshot } from '../../../live/model';
import { LiveView } from '../LiveView';
import { tokenLetters } from '../live-widgets';
import { PlayerLiveBody } from '../PlayerLiveSheet';

const view = (initial: LiveSnapshot, extra: Partial<Parameters<typeof LiveView>[0]> = {}) => render(<LiveView initial={initial} frozen now={PREVIEW_LIVE_NOW} {...extra} />);
const card = (c: HTMLElement, code: string) => c.querySelector<HTMLElement>(`[data-ch-code="${code}"]`);

beforeEach(() => {
  phone.on = false;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

describe('the board', () => {
  it('is the first group only, with a column a hole and the hole being played marked', () => {
    const { container } = view(PREVIEW_LIVE);
    expect(container.querySelectorAll('.ch-lv-board')).toHaveLength(1);
    const priya = screen.getAllByText('Priya Shah')[0]!.closest('li')!;
    expect(priya.querySelectorAll('.ch-lv-fig')).toHaveLength(18);
    expect(priya.querySelector('.ch-lv-fig[data-current]')!.getAttribute('data-hole')).toBe('12');
    expect(container.querySelector('.ch-lv-board .ch-lv-bhead__row[data-row="par"]')!.textContent).toContain('454');
  });
  it('leaves the par row out when two players’ holes differ', () => {
    const [a, b] = [PREVIEW_LIVE.lanes[0]!, PREVIEW_LIVE.lanes[1]!];
    const { container } = view({ ...PREVIEW_LIVE, lanes: [a, { ...b, courseId: 'c-2', holes: b.holes.map((h) => ({ ...h, par: 4 })) }] });
    expect(container.querySelector('.ch-lv-bhead__row[data-row="par"]')).toBeNull();
  });
  it('sums up the players on it, and says nothing for one', () => {
    const { container } = view(PREVIEW_LIVE);
    expect(card(container, 'CH-16623')!.textContent).toMatch(/^\+3 to par together 5 birdies or better/);
    cleanup();
    expect(card(view(PREVIEW_LIVE_ONE).container, 'CH-16623')).toBeNull();
  });
});

describe('the cards beside the board', () => {
  it('a reason opens that player’s round, and focus goes to their row', async () => {
    const { container } = view(PREVIEW_LIVE);
    fireEvent.click(within(card(container, 'CH-16624')!).getByRole('button', { name: /Noor Haddad.*No update since/ }));
    expect(container.querySelector('.ch-lv-panel h2')!.textContent).toBe('Noor Haddad');
    await vi.waitFor(() => expect(document.activeElement!.textContent).toContain('Noor Haddad'));
  });
  it('tells two players with the same initials apart on the course', () => {
    const [a, b] = [PREVIEW_LIVE.lanes[0]!, PREVIEW_LIVE.lanes[1]!];
    const m = tokenLetters([{ ...a, name: 'Priya Shah', initials: 'PS' }, { ...b, name: 'Pat Sample', initials: 'PS' }]);
    expect([...m.values()]).toEqual(['Pr', 'Pa']);
  });
  it('a nine-hole round leaves the other nine blank on a board of eighteen', () => {
    const { container } = view(PREVIEW_LIVE_STARTS);
    const sam = [...container.querySelectorAll('.ch-lv-board li')].find((li) => li.textContent!.includes('Sam Whitfield'))!;
    expect(sam.querySelector('[data-hole="14"]')!.childElementCount).toBe(0);
  });
  it('says so when nobody needs the coach, and is not drawn once everyone is in', () => {
    expect(card(view(PREVIEW_LIVE_ONE).container, 'CH-16625')!.textContent).toContain('Nobody needs you right now');
    cleanup();
    expect(card(view(PREVIEW_LIVE_FINISHED).container, 'CH-16624')).toBeNull();
  });
  it('a last score opens the round it belongs to', () => {
    const { container } = view(PREVIEW_LIVE);
    fireEvent.click(within(card(container, 'CH-16626')!).getByRole('button', { name: /Mateo Lind.*Double on 13, now \+4/ }));
    expect(container.querySelector('.ch-lv-panel h2')!.textContent).toBe('Mateo Lind');
  });
  it('the qualifier opens its standings by name', () => {
    const { container } = view(PREVIEW_LIVE, { qualifierNames: PREVIEW_LIVE_QUALIFIERS });
    const link = within(card(container, 'CH-16629')!).getByRole('link', { name: /Fall qualifier.*Priya leads round \d at −3/ });
    expect(link.getAttribute('href')).toMatch(/^\/golf\/dashboard\/qualifiers\//);
  });
  it('the hardest hole opens everyone’s score on it, steps to the next hole, and a score opens its round', () => {
    const { container } = view(PREVIEW_LIVE);
    fireEvent.click(within(card(container, 'CH-16627')!).getByRole('button', { name: /Hardest today, hole 9/ }));
    const sheet = screen.getByRole('dialog', { name: 'Hole 9' });
    expect(within(sheet).getAllByText('Not played yet').length).toBe(2);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Hole 8' }));
    expect(screen.getByRole('dialog', { name: 'Hole 8' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Hole 8' })).getByRole('button', { name: /Ada Lin/ }));
    expect(container.querySelector('.ch-lv-panel h2')!.textContent).toBe('Ada Lin');
  });
  it('tells VoiceOver who is on a hole and how it plays', () => {
    const { container } = view(PREVIEW_LIVE);
    expect(card(container, 'CH-16618')!.textContent).toContain('Hole 12: Priya Shah, Sofia Reyes');
    expect(card(container, 'CH-16618')!.textContent).toContain('Hole 9: Noor Haddad. +0.2 on average');
  });
  it('one player’s page makes no claim about the qualifier’s field', () => {
    const p = PREVIEW_LIVE.lanes.find((l) => l.qualifierId)!;
    expect(card(view(PREVIEW_LIVE, { scope: { playerId: p.playerId, label: p.name } }).container, 'CH-16629')).toBeNull();
  });
  it('Escape in a hole’s pop-up leaves the round beside the board open', () => {
    const { container } = view(PREVIEW_LIVE);
    fireEvent.click(within(card(container, 'CH-16624')!).getByRole('button', { name: /Noor Haddad/ }));
    fireEvent.click(within(card(container, 'CH-16627')!).getByRole('button', { name: /Hardest today/ }));
    fireEvent.keyDown(within(screen.getByRole('dialog', { name: /^Hole/ })).getAllByRole('button')[0]!, { key: 'Escape', bubbles: true });
    expect(container.querySelector('.ch-lv-panel h2')!.textContent).toBe('Noor Haddad');
  });
  it('gives no finish time for the board while a player has not been heard from', () => {
    expect(card(view(PREVIEW_LIVE).container, 'CH-16623')!.textContent).not.toContain('Last card');
  });
  it('follow the board on a phone', () => {
    phone.on = true;
    const { container } = view(PREVIEW_LIVE);
    const codes = [...container.querySelectorAll('.ch-lv-groups > section')].map((s) => s.getAttribute('data-ch-code'));
    expect(codes).toEqual(['CH-16612', 'CH-16624', 'CH-16626', 'CH-16627', 'CH-16629', 'CH-16613', 'CH-16614']);
  });
});

describe('a player’s round', () => {
  const sofia = PREVIEW_LIVE.lanes[0]!;
  it('draws the round so far in words too, with its pace', () => {
    const { container } = render(<PlayerLiveBody lane={sofia} moments={[]} now={PREVIEW_LIVE_NOW} coach hours="12" />);
    expect(within(card(container, 'CH-16632')!).getByRole('img', { name: '2 under par after 11 holes. Best was 2 under par, after hole 10.' })).toBeTruthy();
    expect(card(container, 'CH-16633')!.textContent).toMatch(/14 minutes a hole\. In at about/);
  });
  it('waits for three holes', () => {
    const { container } = render(<PlayerLiveBody lane={{ ...sofia, thru: 2, holes: sofia.holes.map((h) => (h.n > 2 ? { ...h, score: null, at: null } : h)) }} moments={[]} now={PREVIEW_LIVE_NOW} coach={false} hours="12" />);
    expect(card(container, 'CH-16632')).toBeNull();
    expect(card(container, 'CH-16633')).toBeNull();
  });
});

describe('a day with nobody out', () => {
  it('shows what is next and the last day out, each a way in', () => {
    const { container } = view(PREVIEW_LIVE_EMPTY, { quiet: PREVIEW_LIVE_QUIET });
    expect(within(card(container, 'CH-16635')!).getByRole('link', { name: /Fall Invitational.*Sat, Oct 17, 8:30 AM/ }).getAttribute('href')).toContain('/golf/dashboard/calendar?event=');
    expect(within(card(container, 'CH-16634')!).getAllByRole('link')).toHaveLength(4);
  });
  it('is the plain empty page when neither could be read', () => {
    const { container } = view(PREVIEW_LIVE_EMPTY, { quiet: { last: null, next: null } });
    expect(container.querySelector('.ch-lv-quiet')).toBeNull();
    expect(card(container, 'CH-16619')).not.toBeNull();
  });
});
