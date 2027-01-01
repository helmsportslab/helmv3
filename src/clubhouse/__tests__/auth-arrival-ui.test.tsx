import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const markRead = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/unified-notifications', () => ({ markNotificationRead: markRead }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../screens/auth/SceneMount', () => ({ SceneMount: () => null }));

import { PREVIEW_ARRIVAL_COACH, PREVIEW_ARRIVAL_EMPTY, PREVIEW_ARRIVAL_FAILED, PREVIEW_ARRIVAL_PLAYER, PREVIEW_WELCOME_COACH, PREVIEW_WELCOME_PLAYER } from '../preview/fixtures-auth';
import { HANDOFF_MS, WELCOME_PHONE_AUTO_MS, WELCOME_PHONE_CAP_MS } from '../screens/auth/auth-motion';
import { FixedClock } from '../screens/auth/use-hour';
import { Welcome } from '../screens/auth/Welcome';
import { WelcomeStage } from '../screens/auth/WelcomeStage';
import type { ChArrival } from '../data/arrival-shape';

const media = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width') ? phone : false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));

function open(arrival: ChArrival | null | Promise<ChArrival | null>, data = PREVIEW_WELCOME_COACH) {
  const navigate = vi.fn();
  const view = render(
    <FixedClock.Provider value={new Date(2026, 9, 14, 8, 30)}>
      <WelcomeStage>
        <Welcome data={data} arrival={arrival} navigate={navigate} />
      </WelcomeStage>
    </FixedClock.Provider>,
  );
  return { navigate, ...view };
}
const widgets = () => [...document.querySelectorAll<HTMLAnchorElement>('a.ch-au-wg')];

beforeEach(() => {
  media(false);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
});
afterEach(() => void vi.useRealTimers());

describe('the welcome’s widgets', () => {
  it('a coach sees the next event and the team’s week, each opening its own page', () => {
    open(PREVIEW_ARRIVAL_COACH);
    const [next, week] = widgets();
    expect(next!.textContent).toMatch(/^.*Next up/);
    expect(week!.textContent).toContain('9in 7 days5 of 8 players posted');
    expect(week!.getAttribute('href')).toBe('/golf/dashboard/rounds');
  });

  it('a player sees the next event, whether they owe a reply, and their own last round', () => {
    open(PREVIEW_ARRIVAL_PLAYER, PREVIEW_WELCOME_PLAYER);
    const [next, round] = widgets();
    expect(next!.textContent).toContain('Needs your reply');
    expect(round!.textContent).toContain('74+2');
    expect(round!.getAttribute('href')).toBe('/golf/dashboard/rounds/r1');
  });

  it('opening a widget leaves once, for its page and not the dashboard', () => {
    const { navigate } = open(PREVIEW_ARRIVAL_COACH);
    fireEvent.click(widgets()[1]!);
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 100));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/golf/dashboard/rounds');
  });

  it('a press that asks for a new tab is left to the browser', () => {
    const { navigate } = open(PREVIEW_ARRIVAL_COACH);
    const stop = vi.fn((e: Event) => e.preventDefault());
    document.addEventListener('click', stop);
    fireEvent.click(widgets()[1]!, { metaKey: true });
    document.removeEventListener('click', stop);
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 100));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('Return on a widget is that link’s, not Continue', () => {
    const { navigate } = open(PREVIEW_ARRIVAL_COACH);
    fireEvent.keyDown(widgets()[0]!, { key: 'Enter' });
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 100));
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 100));
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('on a phone, touching the widgets stops it going on by itself; Continue still goes', () => {
    media(true);
    const { navigate } = open(PREVIEW_ARRIVAL_COACH);
    act(() => void vi.advanceTimersByTime(16));
    fireEvent.pointerDown(widgets()[0]!);
    act(() => void vi.advanceTimersByTime(WELCOME_PHONE_AUTO_MS * 3));
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 100));
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('on a phone, an event waiting for a reply keeps the page until the person moves on', () => {
    media(true);
    const next = { ...PREVIEW_ARRIVAL_PLAYER.next, status: 'event', reply: 'needed' } as ChArrival['next'];
    const { navigate } = open({ ...PREVIEW_ARRIVAL_PLAYER, next } as ChArrival);
    act(() => void vi.advanceTimersByTime(WELCOME_PHONE_CAP_MS * 3));
    expect(navigate).not.toHaveBeenCalled();
    expect(document.querySelector('.ch-au-wl-auto')).toBeNull();
  });

  it('the news row of a short phone says how many, and opens the list', () => {
    open(PREVIEW_ARRIVAL_COACH);
    const more = document.querySelector<HTMLElement>('.ch-au-wl-more')!;
    expect(more.textContent).toBe(`${document.querySelectorAll('#ch-au-wl-list li').length} new since you last signed in`);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
  });

  it('CH-15304 CH-15306 a new team is told what goes here, with the page that starts it', () => {
    open(PREVIEW_ARRIVAL_EMPTY);
    expect(widgets().map((a) => [a.getAttribute('data-ch-code'), a.getAttribute('href')])).toEqual([
      ['CH-15304', '/golf/dashboard/calendar?new=1'],
      ['CH-15306', '/golf/dashboard/roster'],
    ]);
  });

  it('CH-15304 CH-15305 a player with nothing yet is never offered the coach’s add event', () => {
    open({ role: 'player', next: { status: 'none' }, round: { status: 'none' } });
    expect(widgets().map((a) => [a.getAttribute('data-ch-code'), a.getAttribute('href')])).toEqual([
      ['CH-15304', '/golf/dashboard/calendar'],
      ['CH-15305', '/golf/dashboard/rounds/new'],
    ]);
  });

  it('CH-15202 CH-15203 CH-15204 a read that failed says so and is never drawn as nothing', () => {
    const { unmount } = open(PREVIEW_ARRIVAL_FAILED);
    expect(widgets().map((a) => a.getAttribute('data-ch-code'))).toEqual(['CH-15202', 'CH-15203']);
    expect(screen.queryByText(/No rounds yet|Nothing coming up/)).toBeNull();
    unmount();
    open({ role: 'coach', next: { status: 'failed' }, week: { status: 'failed' } });
    expect(widgets().map((a) => a.getAttribute('data-ch-code'))).toEqual(['CH-15202', 'CH-15204']);
  });

  it('the cards cut off on their way take only themselves: the greeting, the news and Continue stay', async () => {
    vi.useRealTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let drop = (_: Error) => {};
    const load = new Promise<ChArrival | null>((_ok, no) => (drop = no));
    await act(async () => void open(load));
    await act(async () => drop(new Error('Connection closed.')));
    await waitFor(() => expect(document.querySelector('.ch-au-wg')).toBeNull());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Good morning');
    expect(screen.getByText('Since you last signed in')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue/ })).toBeEnabled();
  });

  it('opening a news row marks it read in the bell, and leaves for it whatever the answer', () => {
    markRead.mockReturnValue(new Promise(() => {}));
    const item = { id: 'notifications:n9', category: 'messages' as const, title: 'A message', body: null, href: '/golf/dashboard/messages', read: { id: 'n9', source: 'notifications' as const } };
    const { navigate } = open(null, { ...PREVIEW_WELCOME_COACH, news: { ...PREVIEW_WELCOME_COACH.news, items: [item] } });
    fireEvent.click(screen.getByRole('link', { name: /A message/ }));
    expect(markRead).toHaveBeenCalledExactlyOnceWith('n9', 'notifications');
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 100));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('/golf/dashboard/messages');
  });

  it('with no team the greeting and the news stand alone', () => {
    open(null);
    expect(document.querySelector('.ch-au-wg')).toBeNull();
    expect(screen.getByText('Since you last signed in')).toBeInTheDocument();
  });

  it('while they load, the greeting, the news and Continue are already there', async () => {
    vi.useRealTimers();
    let land = (_: ChArrival | null) => {};
    const load = new Promise<ChArrival | null>((ok) => (land = ok));
    await act(async () => void open(load));
    expect(document.querySelectorAll('.ch-au-wg[data-shape]')).toHaveLength(2);
    expect(screen.getByRole('button', { name: /Continue/ })).toBeEnabled();
    await act(async () => land(PREVIEW_ARRIVAL_COACH));
    await waitFor(() => expect(widgets()).toHaveLength(2));
    expect(document.querySelector('.ch-au-wg[data-shape]')).toBeNull();
  });
});
