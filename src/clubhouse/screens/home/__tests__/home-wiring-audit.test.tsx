// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The Home audit of 31 Dec 2026: what each fault looked like, held closed. The sheets under Waiting on you / From your coach say what
 * they hold in every state (part loaded, last ask answered, read failed) and stay open while they do; each card's link carries the
 * control id the ledger lists for it; a struck old time is never the words it replaced; a card whose answer changes fades to it;
 * and a phone the server drew the desktop board for gets its own board, with everything on it, once the page takes over.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
const prefs = vi.hoisted(() => ({ showAnimations: true }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: prefs.showAnimations, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => '/golf/dashboard' }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn(async () => ({ success: true })) }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn(async () => ({ success: true })) }));

import '../../../__tests__/dialog-polyfill';
import ledger from '../../../../../config/clubhouse/controls/P002.json';
import type { ChHomeEvent } from '../../../data/home';
import type { ChAskItem, ChPlayerAsks } from '../../../data/player-home';
import { ChangeMarksProvider } from '../../../lib/use-change-marks';
import { ChPhoneHintProvider } from '../../../lib/use-phone';
import { PREVIEW_HOME, PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { PREVIEW_LIVE_NOW, PREVIEW_OWN_PLAYER_ID, PREVIEW_OWN_STATES } from '../../../preview/fixtures-live';
import { PREVIEW_PLAYER_HOME } from '../../../preview/fixtures-player-home';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import type { ChCalChange } from '../../calendar/change-view';
import { CoachHome } from '../CoachHome';
import { PlayerHome } from '../PlayerHome';
import { QueueTile } from '../QueueTile';
import { TeammatesLiveCard } from '../TeammatesLiveCard';
import { UpNext } from '../UpNext';
import { UpNextSlot } from '../UpNextSlot';
import { playerAsksTile, type QueueTileModel } from '../board-model';

const frame = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <PhoneChromeProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </PhoneChromeProvider>
    </ToastProvider>
  </LazyMotion>
);

const realMatch = window.matchMedia;
/** A device of one width: `phone` answers Clubhouse's phone query, `reduce` the OS Reduce Motion one. */
const device = ({ phone = false, reduce = false }: { phone?: boolean; reduce?: boolean }) => {
  window.matchMedia = ((q: string) => ({
    matches: q.includes('reduced-motion') ? reduce : q.includes('max-width: 820px') ? phone : false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
};

const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ cancel: () => {}, finished: Promise.resolve() }) as unknown as Animation);
beforeEach(() => {
  nav.refresh.mockClear();
  animate.mockClear();
  (Element.prototype as unknown as { animate: unknown }).animate = animate;
});
afterEach(() => {
  cleanup();
  window.matchMedia = realMatch;
  localStorage.clear();
  prefs.showAnimations = true;
  delete (Element.prototype as unknown as { animate?: unknown }).animate;
});

const ack = (id: string): ChAskItem => ({ kind: 'ack', id, title: `Post ${id}`, body: 'Bus leaves at 7' });
const asksOf = (items: ChAskItem[]): ChPlayerAsks => ({ rsvps: 0, acks: items.length, tasksDue: 0, items });
const player = (asks: ChPlayerAsks | null, failed = false) => frame(<QueueTile who="player" model={playerAsksTile(asks, failed)} fail={failed ? 'loud' : false} asks={asks} today="2026-10-14" />);
const coachModel = (over: Partial<QueueTileModel>): QueueTileModel => ({ total: 0, kinds: [], dots: [], line: null, partial: false, failed: false, ...over });
const sheet = () => document.querySelector<HTMLElement>('dialog.ch-fsheet-dlg[open]')!;

describe('Waiting on you: the sheet with part of the read missing', () => {
  it('lists what loaded, says the rest did not, and reads again', async () => {
    const kinds = [{ key: 'replies', count: 2, text: '2 event replies', href: '/golf/dashboard/calendar' }];
    render(frame(<QueueTile who="coach" fail={false} model={coachModel({ total: 2, kinds, dots: ['replies', 'replies'], line: '2 event replies', partial: true })} />));
    fireEvent.click(screen.getByRole('button', { name: /^Waiting on you/ }));
    expect(within(sheet()).getByRole('link')).toBeTruthy();
    expect(sheet().textContent).toContain('Some items didn’t load');
    fireEvent.click(within(sheet()).getByRole('button', { name: /Try again/ }));
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it('is never an empty sheet when nothing in the part that loaded is waiting', () => {
    render(frame(<QueueTile who="coach" fail={false} model={coachModel({ partial: true })} />));
    fireEvent.click(screen.getByRole('button', { name: /^Waiting on you/ }));
    expect(sheet().textContent).toContain('Some items didn’t load');
    expect(within(sheet()).getByRole('button', { name: /Try again/ })).toBeTruthy();
  });
});

describe('From your coach: answering the last ask in the sheet', () => {
  it('says there is nothing left while the sheet is open, and stays open once the page reads the answer back', async () => {
    const { rerender } = render(player(asksOf([ack('a')])));
    fireEvent.click(screen.getByRole('button', { name: /^From your coach/ }));
    await act(async () => fireEvent.click(within(sheet()).getByRole('button', { name: 'Got it' })));
    expect(within(sheet()).getByRole('status').textContent).toMatch(/^Nothing left to answer/);
    rerender(player(asksOf([])));
    expect(sheet()).toBeTruthy();
    expect(within(sheet()).getByRole('status').textContent).toMatch(/^Nothing left to answer/);
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(sheet()).toBeNull());
  });

  it('a read that fails while the sheet is open says so in it, with Try again', () => {
    const { rerender } = render(player(asksOf([ack('a')])));
    fireEvent.click(screen.getByRole('button', { name: /^From your coach/ }));
    rerender(player(null, true));
    expect(sheet().textContent).toContain('What your coach is waiting on didn’t load');
    expect(within(sheet()).getByRole('button', { name: /Try again/ })).toBeTruthy();
  });

  it('is titled once', () => {
    render(player(asksOf([ack('a')])));
    fireEvent.click(screen.getByRole('button', { name: /^From your coach/ }));
    expect(within(sheet()).getAllByText('From your coach')).toHaveLength(1);
  });
});

describe('Each control on Home carries its own ledger id', () => {
  const live = new Set((ledger as { controls: Array<{ id: string }> }).controls.map((c) => c.id));
  const ids = () => [...document.querySelectorAll<HTMLElement>('[data-ctl]')].filter((el) => el.closest('main') || el.closest('[data-tile]')).map((el) => el.dataset.ctl!);
  const goId = (tile: string) => document.querySelector<HTMLElement>(`[data-tile="${tile}"] .ch-h-tile__go`)?.dataset.ctl;

  it.each([
    ['coach', { scoring: 'CTL-P002-100', rounds: 'CTL-P002-099', week: 'CTL-P002-105', queue: 'CTL-P002-107', game: 'CTL-P002-108', players: 'CTL-P002-110' }],
    ['player', { scoring: 'CTL-P002-101', rounds: 'CTL-P002-099', week: 'CTL-P002-105', queue: 'CTL-P002-107', game: 'CTL-P002-115' }],
  ] as const)('the %s board', (who, tiles) => {
    for (const phone of [false, true]) {
      device({ phone });
      render(frame(who === 'coach' ? <CoachHome data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} /> : <PlayerHome data={PREVIEW_PLAYER_HOME} now={PREVIEW_HOME_NOW} />));
      for (const [tile, id] of Object.entries(tiles)) expect(goId(tile), tile).toBe(id);
      const mine = ids().filter((id) => id.startsWith('CTL-P002-'));
      expect(mine.length).toBeGreaterThan(5);
      expect(mine.filter((id) => !live.has(id))).toEqual([]);
      cleanup();
    }
  });
});

describe('Up next: the struck old time', () => {
  const change = (time: string): ChCalChange => ({
    id: 'c1', kind: 'several', badge: 'Changed', at: '2026-10-14T18:14:00.000Z', byMe: false, partial: false, was: { time, place: 'Old gym' }, rowMark: true, count: 1, reason: null,
    fromSlot: { date: '2026-10-15', start: null, label: null }, byLabel: null, title: '', body: '', panelLine1: '', panelRows: [], panelLine2: '', liveText: '',
  });
  const show = (e: Partial<ChHomeEvent>) =>
    render(frame(<ChangeMarksProvider marks={[]}><UpNext e={{ ...PREVIEW_HOME.phone.next!, location: 'New gym', ...e }} now={new Date(PREVIEW_HOME_NOW)} /></ChangeMarksProvider>));
  const struck = () => [...document.querySelectorAll('.ch-h-up__was s')].map((s) => s.textContent);

  it('is left out when it says the same as the time above it (an all-day event whose last day moved)', () => {
    show({ allDay: true, change: change('All day') });
    expect(struck()).toEqual(['was Old gym']);
  });

  it('stays when it says something else', () => {
    show({ allDay: true, change: change('3:00 PM') });
    expect(struck()).toEqual(['was 3:00 PM', 'was Old gym']);
    cleanup();
    show({ allDay: false, change: change('All day') });
    expect(struck()).toEqual(['was All day', 'was Old gym']);
  });
});

describe('Motion: a card whose answer changes', () => {
  const slot = (e: ChHomeEvent | null, fail: 'loud' | false = false) => frame(<UpNextSlot who="coach" e={e} now={new Date(PREVIEW_HOME_NOW)} fail={fail} />);
  const fades = () => animate.mock.calls.filter(([frames]) => frames[0]?.opacity === 0 && frames[1]?.opacity === 1 && !frames[0]?.transform);

  it('fades to it, never on first paint, and only when what it says changed', () => {
    const { rerender } = render(player(null, true));
    expect(fades()).toHaveLength(0);
    rerender(player(asksOf([ack('a')])));
    expect(fades()).toHaveLength(1);
    rerender(player(asksOf([ack('a'), ack('b')])));
    expect(fades()).toHaveLength(1);
  });

  it('Up next does the same between its green card and the others', () => {
    const { rerender } = render(slot(null, 'loud'));
    expect(fades()).toHaveLength(0);
    rerender(slot(PREVIEW_HOME.phone.next!));
    expect(fades()).toHaveLength(1);
  });

  it('is a fade under Reduce Motion too, and nothing with Animations off', () => {
    device({ reduce: true });
    const { rerender } = render(player(null, true));
    rerender(player(asksOf([ack('a')])));
    expect(fades()).toHaveLength(1);
    cleanup();
    animate.mockClear();
    prefs.showAnimations = false;
    const off = render(player(null, true));
    off.rerender(player(asksOf([ack('a')])));
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('Teammates on the course', () => {
  const mates = PREVIEW_OWN_STATES.teammates!.snapshot;

  it('is in the server’s own page, so it does not push the board down after paint', () => {
    device({ phone: true });
    const html = renderToString(<TeammatesLiveCard initial={mates} playerId={PREVIEW_OWN_PLAYER_ID} serverNow={PREVIEW_LIVE_NOW} />);
    expect(html).toContain('Teammates on the course');
  });

  it('See all puts focus on the first lane it adds and fades the added lanes in, still under Reduce Motion', () => {
    const open = () => {
      const { container } = render(frame(<TeammatesLiveCard initial={mates} playerId={PREVIEW_OWN_PLAYER_ID} frozen now={PREVIEW_LIVE_NOW} />));
      fireEvent.click(screen.getByRole('button', { name: 'See all 6' }));
      return container;
    };
    const box = open();
    expect(box.querySelectorAll('.ch-lv-lane')[4]!.contains(document.activeElement)).toBe(true);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0]![0][0]).toHaveProperty('transform');
    cleanup();
    animate.mockClear();
    device({ reduce: true });
    open();
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0]![0][0]).not.toHaveProperty('transform');
  });
});

/**
 * An iPhone screenshot of Home showed the header and nothing under it: the server had drawn the desktop board (a stale layout
 * cookie), which home.css keeps hidden at phone width until the page takes over. This is that hand-off.
 */
describe('A phone the server drew the desktop board for', () => {
  let root: Root | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
  });
  it.each([
    ['coach', <CoachHome key="c" data={PREVIEW_HOME} now={PREVIEW_HOME_NOW} />],
    ['player', <PlayerHome key="p" data={PREVIEW_PLAYER_HOME} now={PREVIEW_HOME_NOW} />],
  ] as const)('the %s gets the phone board, whole, as the page takes over', async (_who, home) => {
    device({ phone: true });
    const tree = <ChPhoneHintProvider phone={false}>{frame(home)}</ChPhoneHintProvider>;
    const box = document.createElement('div');
    document.body.append(box);
    box.innerHTML = renderToString(tree);
    expect(box.querySelector('.ch-h-main--desk')).toBeTruthy();
    const errors: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(box, tree, { onRecoverableError: (e) => errors.push(e) });
    });
    expect(errors).toEqual([]);
    expect(box.querySelector('.ch-h-main--desk')).toBeNull();
    expect(box.querySelector('h1')!.textContent).toMatch(/\S/);
    expect(box.querySelectorAll('[data-tile]').length).toBeGreaterThanOrEqual(5);
    expect(document.cookie).toContain('ch_phone=1');
  });
});
