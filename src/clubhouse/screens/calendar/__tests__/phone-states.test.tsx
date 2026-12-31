import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => ({ value: '' }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(query.value),
  redirect: vi.fn(),
}));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: vi.fn() }));
vi.mock('../../../routes/team', () => ({ resolveClubhouseTeam: vi.fn() }));
const ok = vi.hoisted(() => vi.fn(() => Promise.resolve({ success: true, data: [] })));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: ok, updateGolfEvent: ok, deleteGolfEvent: ok, respondToEvent: ok }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: ok, deleteCoachBlockedTime: ok }));
vi.mock('@/app/golf/actions/recurring-events', () => ({ createRecurringEvent: ok, deleteRecurringEvent: ok, editRecurringEvent: ok }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: ok, createCalendarFeed: ok, regenerateCalendarFeed: ok, deleteCalendarFeed: ok }));
vi.mock('@/app/golf/actions/event-documents', () => ({ getEventDocuments: ok, attachDocumentToEvent: ok, detachDocumentFromEvent: ok }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: ok }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: ok, markAttendance: ok }));
vi.mock('@/app/golf/actions/travel', () => ({ getItineraryForEvent: () => Promise.resolve({ success: true, data: null }) }));
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => true }));

import type { ChCalendarData } from '../../../data/calendar';
import type { ChCalView } from '../model';
import { Calendar } from '../Calendar';
import { PhoneSkeleton } from '../CalendarPhoneSkeleton';
import { MonthGrid } from '../month';
import { ToastProvider } from '../../../ui/Toast';
import { ClubhouseMarker } from '../../../shell/context';
import { PREVIEW_CALENDAR, PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(() => {
  cleanup();
  query.value = '';
  vi.useRealTimers();
});

const ROLES = [
  ['coach', PREVIEW_CALENDAR],
  ['player', PREVIEW_CALENDAR_PLAYER],
] as const;
const wrap = (data: ChCalendarData) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar frozen data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const named = (re: RegExp) => screen.queryAllByRole('button', { name: re }).map((b) => b.getAttribute('aria-label') ?? b.textContent);

describe.each(ROLES)('the iPhone page for a %s', (role, base) => {
  it('has one Previous and one Next on Day and Month, and none on List', () => {
    for (const [view, want] of [
      ['day', ['Previous day', 'Next day']],
      ['month', ['Previous month', 'Next month']],
      ['agenda', []],
    ] as const) {
      const { unmount } = wrap({ ...base, view });
      expect(named(/^(Previous|Next) (day|month|week)$/)).toEqual(want);
      unmount();
    }
  });

  it.each([
    ['day', 'No events on this day'],
    ['month', 'No events this month'],
    ['agenda', 'No events coming up'],
  ] as const)('%s with nothing in it says "%s", once, and only a coach is offered New event', (view, title) => {
    const { container } = wrap({ ...base, view, events: [], attention: null } as ChCalendarData);
    const empty = container.querySelectorAll('.ch-calm .ch-empty:not([inert] *)');
    expect(empty).toHaveLength(1);
    expect(empty[0]!.textContent).toContain(title);
    expect(empty[0]!.querySelectorAll('button')).toHaveLength(role === 'coach' ? 1 : 0);
  });

  it('a free day in a month with events is one quiet line, not an empty state', () => {
    const { container } = wrap({ ...base, view: 'month', anchor: '2026-10-30' });
    expect(container.querySelector('[data-ch-code="CH-6308"]')!.textContent).toBe('No events on this day');
    expect(container.querySelector('.ch-calm-monthday .ch-empty')).toBeNull();
  });

  it.each(['day', 'month', 'agenda'] as const)('%s with no answer from the server never reads as empty, and offers Try again', (view) => {
    const { container } = wrap({ ...base, view, events: [], eventsError: true });
    expect(container.querySelectorAll('.ch-calm-fail:not([inert] *)')).toHaveLength(1);
    expect(screen.getByText('The calendar didn’t load')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    expect(container.querySelector('.ch-calm .ch-empty:not([inert] *)')).toBeNull();
    expect(screen.queryByText(/^No events|Nothing to accept|Nothing needs you|^0 /)).toBeNull();
  });

  it('only the replies missing: the events stay, under a strip that says what is missing', () => {
    const { container } = wrap({ ...base, view: 'agenda', rsvpError: true });
    // The coach reads it on the green; the player's To accept card says it, with Try again.
    expect(container.querySelector(role === 'coach' ? '.ch-calm-attn' : '.ch-mt--note')!.textContent).toMatch(/[Rr]eplies didn’t load/);
    expect(container.querySelector('.ch-calm-fail')).toBeNull();
    expect(container.querySelectorAll('.ch-ag__day').length).toBeGreaterThan(0);
  });
});

describe('the page as it loads', () => {
  const skeleton = (view: ChCalView, role: 'coach' | 'player' = 'coach') =>
    render(
      <ClubhouseMarker role={role}>
        <PhoneSkeleton view={view} />
      </ClubhouseMarker>,
    ).container;
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
  });

  it('shows what is already known: the date, the switch, the week with no dots', () => {
    const c = skeleton('day');
    expect(c.querySelector('h2')!.textContent).toBe('Wed, Dec 30');
    expect([...c.querySelectorAll('.ch-wks__d b')].map((b) => b.textContent)).toEqual(['27', '28', '29', '30', '31', '1', '2']);
    expect(c.querySelector('.ch-wks__d.is-on b')!.textContent).toBe('30');
    expect(c.querySelector('.ch-wks__d i span')).toBeNull();
    expect(c.querySelector('.ch-seg__b.is-on')!.textContent).toBe('Day');
  });

  it('takes the day from the address, and today when the address is no date', () => {
    query.value = 'date=2027-02-05';
    expect(skeleton('day').querySelector('h2')!.textContent).toBe('Fri, Feb 5');
    cleanup();
    query.value = 'date=2027-99-99';
    expect(skeleton('day').querySelector('h2')!.textContent).toBe('Wed, Dec 30');
  });

  it('draws the month’s own days with no marks, and no count', () => {
    const c = skeleton('month');
    expect(c.querySelectorAll('.ch-calm-month__c')).toHaveLength(35);
    expect(c.querySelector('.ch-calm-month__dots')).toBeNull();
    expect(c.textContent).not.toMatch(/event/i);
  });

  it('gives a player’s List its Needs you card, and a coach’s none', () => {
    expect(skeleton('agenda', 'player').querySelector('.ch-mt')).not.toBeNull();
    cleanup();
    expect(skeleton('agenda').querySelector('.ch-mt')).toBeNull();
  });

  it('is a picture: hidden from VoiceOver and out of reach', () => {
    const page = skeleton('day').querySelector('.ch-calm-skel')!;
    expect(page.getAttribute('aria-hidden')).toBe('true');
    expect(page.hasAttribute('inert')).toBe(true);
  });
});

describe('the month under a finger', () => {
  const now = { date: '2026-10-14', hour: 12 };
  const drag = (el: Element, dx: number, release = true) => {
    const at = (x: number) => ({ pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: 300 });
    act(() => {
      fireEvent.pointerDown(el, at(300));
      fireEvent.pointerMove(el, at(300 + Math.sign(dx) * 20));
      fireEvent.pointerMove(el, at(300 + dx));
      if (release) fireEvent.pointerUp(el, at(300 + dx));
    });
  };
  const grid = (onStep: (dir: 1 | -1, swiped?: boolean) => boolean) =>
    render(<MonthGrid anchor="2026-10-14" events={[]} now={now} onPick={vi.fn()} onStep={onStep} onMonth={vi.fn()} />).container;

  it('pulls the next month in beside this one, out of VoiceOver’s reach', () => {
    const c = grid(() => true);
    expect(c.querySelector('.ch-calm-month__side')).toBeNull();
    drag(c.querySelector('.ch-calm-month')!, -80, false);
    const side = c.querySelector('.ch-calm-month__side')!;
    expect(side.getAttribute('data-dir')).toBe('1');
    expect(side.hasAttribute('inert')).toBe(true);
    expect(side.querySelector('[aria-label^="Sun, November 1"]')).not.toBeNull();
    expect(screen.getAllByRole('grid')).toHaveLength(1);
  });

  it('turns once past the mark, and not short of it', () => {
    const step = vi.fn(() => true);
    drag(grid(step).querySelector('.ch-calm-month')!, -260);
    expect(step.mock.calls).toEqual([[1, true]]);
  });
});

describe('the big date and the bar', () => {
  const at = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    act(() => void window.dispatchEvent(new Event('scroll')));
  };
  afterEach(() => {
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('a scroll that stops part way goes on to the nearer end, and never while a finger is down', () => {
    vi.useFakeTimers();
    const to = vi.fn();
    vi.stubGlobal('scrollTo', to);
    wrap({ ...PREVIEW_CALENDAR, view: 'day' });
    to.mockClear();
    act(() => void window.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{}] })));
    at(30);
    act(() => void vi.advanceTimersByTime(400));
    expect(to).not.toHaveBeenCalled();
    act(() => void window.dispatchEvent(Object.assign(new Event('touchend'), { touches: [] })));
    act(() => void vi.advanceTimersByTime(400));
    expect(to.mock.lastCall![0]).toMatchObject({ top: 44 });
    at(10);
    act(() => void vi.advanceTimersByTime(400));
    expect(to.mock.lastCall![0]).toMatchObject({ top: 0 });
    vi.unstubAllGlobals();
  });
});
