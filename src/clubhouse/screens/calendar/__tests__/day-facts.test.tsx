import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), redirect: vi.fn() }));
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
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => phone.on }));

import type { ChCalendarData } from '../../../data/calendar';
import { lightDay, nextCompetition, nextFree, weekLoad } from '../day-facts';
import { hoursWords } from '../week-figures';
import type { ChCalEvent } from '../model';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

// The preview's own today.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-14T18:40:00Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  phone.on = false;
});

const DAY = '2026-12-03';
const ev = (id: string, over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id, type: 'practice', title: `Practice ${id}`, date: DAY, start: 15, end: 17, allDay: false, location: 'Range', notes: null, recurring: null,
  people: ['a', 'b'], rsvp: {}, rsvpRequired: false, owner: null, busyOnly: false, instructor: null, pattern: null, canEdit: true, cancelled: false, seriesId: null,
  startIso: '2026-12-03T20:00:00Z', span: null, ...over,
});
const now = { date: DAY, hour: 9 };

describe('the sums under the day', () => {
  it('counts hours once where events lie over each other, and leaves out what is not the team’s time', () => {
    const w = weekLoad([ev('1'), ev('2', { start: 16, end: 18 }), ev('3', { cancelled: true, start: 8, end: 10 }), ev('4', { type: 'busy', start: 8, end: 10 }), ev('5', { notInvited: true, start: 8, end: 10 }), ev('6', { type: 'class', start: 10, end: 11.25 })], DAY);
    expect([w.hours, w.n, w.classes]).toEqual([3, 2, 1.25]);
  });

  it('says an event with no end is without hours, and adds none for it', () => {
    const w = weekLoad([ev('1'), ev('2', { noEnd: true, end: 19 }), ev('3', { allDay: true, start: null, end: null })], DAY);
    expect([w.hours, w.n, w.untimed]).toEqual([2, 3, 2]);
    expect(w.days.find((d) => d.date === DAY)!.whole).toBe(true);
  });

  it('writes hours as people say them', () => {
    expect([0.75, 2, 2.25].map(hoursWords)).toEqual(['45 min', '2 h', '2 h 15 min']);
  });

  it('finds the next competition and the practices still to come before it, today’s one that is on included', () => {
    const comp = ev('t', { type: 'tournament', title: 'Coastal', date: '2026-12-08', start: 8, end: 17 });
    const c = nextCompetition([comp, ev('on', { start: 8, end: 10 }), ev('done', { start: 6, end: 8 }), ev('next', { date: '2026-12-05' }), ev('after', { date: '2026-12-09' }), ev('q', { type: 'qualifier', date: '2026-12-04', cancelled: true })], now)!;
    expect([c.name, c.days, c.practices, c.live]).toEqual(['Coastal', 5, 2, false]);
  });

  it('offers no time that a class, an event or an unknown traveller stands in', () => {
    const light = () => ({ rise: 7, set: 17 }) as never;
    const mon = (over: Partial<ChCalEvent>) => ev('x', { date: '2026-12-04', ...over });
    const free = (events: ChCalEvent[], people = ['a', 'b'], hour = 18) => nextFree({ events, people, terms: null, now: { date: DAY, hour }, to: '2026-12-20', light });
    expect(free([mon({ type: 'class', owner: 'a', people: ['a'], start: 8, end: 17 }), ev('trip', { date: '2026-12-05', trip: {} as never, people: [], allDay: true, start: null, end: null })])?.date).toBe('2026-12-06');
    expect(free([], [])).toBeNull();
    const at = free([mon({ type: 'meeting', start: 14, end: 16 })])!;
    expect(at.date).toBe('2026-12-04');
    expect(at.to <= 14 || at.from >= 16).toBe(true);
    expect(at.to).toBeLessThanOrEqual(17);
  });

  it('skips a day that already has a practice, a competition or travel, as the desktop page does', () => {
    const free = (events: ChCalEvent[], hour = 19) => nextFree({ events, people: ['a'], terms: null, now: { date: DAY, hour }, to: '2026-12-20' });
    for (const type of ['practice', 'qualifier', 'tournament', 'travel'] as const) expect(free([ev('x', { type, date: '2026-12-04', start: 8, end: 9 })])?.date).toBe('2026-12-05');
    // An event that names nobody is the whole team's.
    expect(free([ev('camp', { type: 'other', date: '2026-12-04', people: [], allDay: true, start: null, end: null })])?.date).toBe('2026-12-05');
    // Today counts while two hours of it are left.
    expect(free([], 9)).toEqual({ date: DAY, from: 15, to: 17 });
  });

  it('marks golf that runs past sunset, and not golf the sun sees out or a meeting indoors', () => {
    const light = { rise: 7, set: 17 } as never;
    expect(lightDay([ev('1', { end: 18 })], DAY, light).dark?.by).toBe(1);
    expect(lightDay([ev('1', { end: 18, type: 'meeting' })], DAY, light).dark).toBeNull();
    expect(lightDay([ev('1', { end: 17.1 })], DAY, light).dark).toBeNull();
  });
});

const data = (over: Partial<ChCalendarData> = {}): ChCalendarData => ({ ...PREVIEW_CALENDAR, view: 'week', ...over });
const draw = (d: ChCalendarData, role: 'coach' | 'player' = 'coach') => {
  phone.on = true;
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <Calendar data={role === 'player' ? { ...d, role: 'player' } : d} />
      </ToastProvider>
    </LazyMotion>,
  );
};

describe('the cards under the iPhone’s day', () => {
  it('a bar of the week turns to its day', async () => {
    draw(data());
    const week = screen.getByRole('region', { name: /^(This week|Week of )/ });
    const bar = within(week).getAllByRole('button').find((b) => b.getAttribute('aria-pressed') === 'false')!;
    await userEvent.click(bar);
    expect(within(screen.getByRole('region', { name: /^(This week|Week of )/ })).getByRole('button', { name: bar.getAttribute('aria-label')! })).toHaveAttribute('aria-pressed', 'true');
  });

  it('the next competition opens its event', async () => {
    const { container } = draw(data());
    const key = container.querySelector<HTMLElement>('[data-ctl="CTL-P006-253"]')!;
    const name = key.querySelector('.ch-pcard__b > b')!.textContent!;
    await userEvent.click(key);
    expect((await screen.findAllByRole('dialog')).some((d) => d.textContent!.includes(name))).toBe(true);
  });

  it('New event opens on the free time it names', async () => {
    const { container } = draw(data({ classTerms: {} }));
    const key = container.querySelector<HTMLElement>('[data-ctl="CTL-P006-252"]')!;
    const [, hour] = /, ([\d:]+ [AP]M)$/.exec(key.getAttribute('aria-label')!)!;
    await userEvent.click(key);
    const form = await screen.findByRole('dialog', { name: /New event/ });
    expect([...form.querySelectorAll('input, select, button')].map((x) => (x as HTMLInputElement).value || x.textContent).join(' ')).toContain(hour!.replace(/ [AP]M/, ''));
  });

  it('says nothing from a read that failed', () => {
    const { container, unmount } = draw(data({ eventsError: true, events: [] }));
    expect(container.querySelectorAll('.ch-calm-under > *')).toHaveLength(0);
    unmount();
    expect(draw(data({ classTerms: {}, classesError: true })).container.querySelector('.ch-pcard--free')).toBeNull();
  });

  it('offers no open time when the replies or trips didn’t load: who is busy isn’t known', () => {
    for (const bad of [{ rsvpError: true }, { tripsError: true }]) {
      const { container, unmount } = draw(data({ classTerms: {}, ...bad }));
      expect(container.querySelector('.ch-pcard--free')).toBeNull();
      unmount();
    }
  });

  it('a player’s week leaves out what they said no to', () => {
    const me = PREVIEW_CALENDAR.people[0]!.id;
    const one = (rsvp: 'accepted' | 'declined') => data({ viewerPlayerId: me, events: [ev('1', { date: '2026-10-14', start: 15, end: 18, people: [me], rsvp: { [me]: rsvp } }), ev('2', { date: '2026-10-15', people: [me], rsvp: { [me]: 'accepted' } })] } as Partial<ChCalendarData>);
    const first = draw(one('accepted'), 'player');
    expect(first.container.querySelector('.ch-pcard--week .ch-br-fig__v')!.textContent).toBe('5 h');
    first.unmount();
    expect(draw(one('declined'), 'player').container.querySelector('.ch-pcard--week .ch-br-fig__v')!.textContent).toBe('2 h');
  });

  it('a player is never told who is free, out or still to accept', () => {
    const { container } = draw(data({ classTerms: {} }), 'player');
    expect(container.querySelector('.ch-pcard--free')).toBeNull();
    expect(container.querySelector('.ch-calm-rf .ch-br-meter')).toBeNull();
    expect(container.textContent).not.toMatch(/injured or away|not accepted|No plan yet/);
  });
});
