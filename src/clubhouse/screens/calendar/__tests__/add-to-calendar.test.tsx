import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let native = false;
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => native }));
const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
const feeds = vi.hoisted(() => ({
  getCalendarFeeds: vi.fn(),
  createCalendarFeed: vi.fn(),
  regenerateCalendarFeed: vi.fn(),
  deleteCalendarFeed: vi.fn(),
}));
vi.mock('@/app/golf/actions/calendar-feeds', () => feeds);
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn(), updateGolfEvent: vi.fn(), deleteGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: vi.fn(), deleteRecurringEvent: vi.fn(), editRecurringEvent: vi.fn() }));

import { SubscribeSheet } from '../editor';
import { eventPeekActions } from '../peek';
import { __resetLiveFeedForTests, addsInApp, eventIcsHref, hasLiveFeed, offersAddToCalendar, opensWebcal } from '../add-to-calendar';
import type { ChCalEvent } from '../model';
import { ToastProvider } from '../../../ui/Toast';
import '../../../__tests__/dialog-polyfill';

/**
 * NA-5 and NA-6 (owner picks, 3 Dec 2026). Subscribe opens Calendar's own Subscribe prompt (webcal) where Apple's
 * Calendar answers it, with Copy link beside it; elsewhere Copy link stays the row's action. Add to Calendar hands one
 * event to iOS's event preview, on the web, for an event that is still ahead and that no live feed already carries.
 */
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const PLAYER = 'player' as const;
const MINE = { id: 'f2', name: 'Mine', type: 'personal' as const, url: 'https://helm.test/api/calendar/feeds/mine' };

let assign: ReturnType<typeof vi.fn>;
type ShellWindow = Window & { webkit?: unknown; __helmNative?: unknown };
/** An app build of the native premium pass: the shell bridge's handler and what it announces (helm-shell.ts). */
function shellBuild(caps: string[]) {
  (window as ShellWindow).webkit = { messageHandlers: { helmBridge: { postMessage: vi.fn() } } };
  (window as ShellWindow).__helmNative = { bridge: 1, caps };
}
const realLocation = window.location;
beforeEach(() => {
  native = false;
  hapticSpy.mockClear();
  __resetLiveFeedForTests();
  for (const f of Object.values(feeds)) f.mockReset();
  feeds.getCalendarFeeds.mockResolvedValue({ success: true, data: [MINE] });
  assign = vi.fn();
  Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, assign, href: realLocation.href } });
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  vi.unstubAllGlobals();
  delete (window as ShellWindow).webkit;
  delete (window as ShellWindow).__helmNative;
});

function sheet(ua: string) {
  vi.stubGlobal('navigator', { ...navigator, userAgent: ua, clipboard: { writeText: vi.fn(async () => {}) } });
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <SubscribeSheet open onClose={vi.fn()} role={PLAYER} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return user;
}
const row = async () => (await screen.findByText('My schedule', { selector: 'b' })).closest('.ch-feed') as HTMLElement;

describe('Subscribe (NA-5)', () => {
  it('on an iPhone or a Mac, Subscribe opens the webcal link, with no haptic; Copy link still copies', async () => {
    const user = sheet(IPHONE);
    const r = await row();
    await user.click(within(r).getByRole('button', { name: 'Subscribe' }));
    expect(assign).toHaveBeenCalledWith('webcal://helm.test/api/calendar/feeds/mine');
    expect(hapticSpy).not.toHaveBeenCalled();
    await user.click(within(r).getByRole('button', { name: 'Copy link' }));
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('on Windows there is no Subscribe: Copy link is the row’s action, as before', async () => {
    sheet(WINDOWS);
    const r = await row();
    expect(within(r).queryByRole('button', { name: 'Subscribe' })).toBeNull();
    expect(within(r).getAllByRole('button', { name: 'Copy link' })).toHaveLength(1);
  });

  it('Apple devices open webcal; others don’t, nor an app build without webcalV1 (Capacitor keeps an allowed host’s link in the WebView)', () => {
    expect(opensWebcal({ userAgent: MAC })).toBe(true);
    expect(opensWebcal({ userAgent: IPHONE })).toBe(true);
    expect(opensWebcal({ userAgent: WINDOWS })).toBe(false);
    native = true;
    expect(opensWebcal({ userAgent: IPHONE })).toBe(false);
  });

  it('an app build that hands webcal links to iOS (webcalV1) opens Subscribe too', () => {
    native = true;
    shellBuild(['webcalV1']);
    expect(opensWebcal({ userAgent: IPHONE })).toBe(true);
  });
});

const ev = (over: Partial<ChCalEvent> = {}): ChCalEvent =>
  ({
    id: '6f1c2a90-aaaa-4bbb-8ccc-000000000001',
    type: 'qualifier',
    title: 'Qualifier, round 1',
    date: '2026-12-05',
    start: 9 * 60,
    end: 14 * 60,
    allDay: false,
    location: 'Stonewall Links',
    cancelled: false,
    span: null,
    people: [],
    rsvp: {},
    rsvpRequired: false,
    startIso: '2026-12-05T15:00:00Z',
    ...over,
  }) as unknown as ChCalEvent;
const NOW = new Date(2026, 11, 3, 12);

describe('Add to Calendar (NA-6)', () => {
  it('offered for an event still ahead, on the web, with no live feed', () => {
    expect(offersAddToCalendar(ev(), false, NOW, false)).toBe(true);
    // A multi-day event still running counts as ahead.
    expect(offersAddToCalendar(ev({ date: '2026-12-01', span: { from: '2026-12-01', to: '2026-12-04' } }), false, NOW, false)).toBe(true);
  });

  it('not for a past, cancelled, class or busy event, a trip, or an id that isn’t an event', () => {
    expect(offersAddToCalendar(ev({ date: '2026-12-02' }), false, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev({ cancelled: true }), false, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev({ type: 'class' as ChCalEvent['type'] }), false, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev({ type: 'busy' as ChCalEvent['type'] }), false, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev({ trip: { id: 't1', leaves: null, returns: null } }), false, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev({ id: 'trip-t1' }), false, NOW, false)).toBe(false);
  });

  it('not with a live feed, not while that is unknown, and not in an app build without it', () => {
    expect(offersAddToCalendar(ev(), true, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev(), null, NOW, false)).toBe(false);
    expect(offersAddToCalendar(ev(), false, NOW, true)).toBe(false);
  });

  it('in an app build with iOS’s New Event sheet (calendarEventV1): offered on the same terms as the web', () => {
    expect(offersAddToCalendar(ev(), false, NOW, true, true)).toBe(true);
    expect(offersAddToCalendar(ev(), true, NOW, true, true)).toBe(false);
    expect(offersAddToCalendar(ev({ cancelled: true }), false, NOW, true, true)).toBe(false);
    native = true;
    expect(addsInApp()).toBe(false);
    shellBuild(['calendarEventV1']);
    expect(addsInApp()).toBe(true);
    expect(offersAddToCalendar(ev(), false, NOW)).toBe(true);
  });

  it('the peek item takes the app’s own way when given one', () => {
    const inApp = vi.fn();
    const add = eventPeekActions(ev(), false, new Map(), vi.fn(), undefined, inApp).at(-1)!;
    expect(add.label).toBe('Add to Calendar');
    add.onSelect!();
    expect(inApp).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it('a live feed is one a calendar app read in the last seven days', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    expect(hasLiveFeed([{ last_synced_at: '2026-12-03T11:00:00Z' }], now)).toBe(true);
    expect(hasLiveFeed([{ last_synced_at: '2026-11-20T11:00:00Z' }], now)).toBe(false);
    expect(hasLiveFeed([{ last_synced_at: null }, {}], now)).toBe(false);
  });

  it('the peek item comes after Directions and opens the event’s calendar file by a full navigation', () => {
    const actions = eventPeekActions(ev(), false, new Map(), vi.fn(), undefined, true);
    expect(actions.map((a) => a.label)).toEqual(['Open', 'Directions', 'Add to Calendar']);
    const add = actions.at(-1)!;
    expect(add.href).toBeUndefined();
    add.onSelect!();
    expect(assign).toHaveBeenCalledWith(eventIcsHref(ev().id));
    expect(eventIcsHref(ev().id)).toBe('/api/calendar/events/6f1c2a90-aaaa-4bbb-8ccc-000000000001/ics');
    expect(eventPeekActions(ev(), false, new Map(), vi.fn()).map((a) => a.label)).not.toContain('Add to Calendar');
  });
});
