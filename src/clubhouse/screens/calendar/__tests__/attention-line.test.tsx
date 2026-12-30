import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
vi.mock('../../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => true }));

import type { ChCalendarData } from '../../../data/calendar';
import type { ChCalEvent } from '../model';
import { attentionLine } from '../inspector';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR, PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(cleanup);

const DAY = '2026-12-03';
const ev = (id: string, over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id,
  type: 'meeting',
  title: `Meeting ${id}`,
  date: DAY,
  start: 18.25,
  end: 18.75,
  allDay: false,
  location: 'Clubhouse',
  notes: null,
  recurring: null,
  people: ['jonah', 'ava', 'cole'],
  rsvp: { ava: 'accepted' },
  rsvpRequired: true,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: true,
  cancelled: false,
  seriesId: null,
  startIso: '2026-12-03T23:15:00Z',
  span: null,
  ...over,
});
const now = { date: DAY, hour: 9 };
const overlap = { id: 'o1', eventId: 'a', who: 'jonah', from: 18.25, to: 18.75 } as never;

describe('CAL-1: the week’s Needs attention in one line', () => {
  it('a coach: overlaps and the players who haven’t accepted this week; nothing when nothing is due', () => {
    const events = [ev('a'), ev('b', { date: '2026-12-05', startIso: '2026-12-05T23:15:00Z' })];
    expect(attentionLine({ now, events, overlaps: [overlap], role: 'coach', viewerPlayerId: null, rsvpError: false })).toBe('1 overlap · 4 not accepted this week');
    expect(attentionLine({ now, events: [ev('a', { rsvpRequired: false })], overlaps: [], role: 'coach', viewerPlayerId: null, rsvpError: false })).toBeNull();
    // Cancelled events are out, and next week's too.
    expect(attentionLine({ now, events: [ev('a', { cancelled: true }), ev('c', { date: '2026-12-11' })], overlaps: [], role: 'coach', viewerPlayerId: null, rsvpError: false })).toBeNull();
  });

  it('a player: their own owed replies only', () => {
    const events = [ev('a'), ev('b', { date: '2026-12-05', startIso: '2026-12-05T23:15:00Z' }), ev('c', { people: ['ava', 'cole'] })];
    expect(attentionLine({ now, events, overlaps: [], role: 'player', viewerPlayerId: 'jonah', rsvpError: false })).toBe('2 events to accept');
    expect(attentionLine({ now, events: [ev('a')], overlaps: [], role: 'player', viewerPlayerId: 'jonah', rsvpError: false })).toBe('1 event to accept');
  });

  it('a failed replies read never claims caught up', () => {
    expect(attentionLine({ now, events: [], overlaps: [], role: 'coach', viewerPlayerId: null, rsvpError: true })).toBe('Replies didn’t load');
    expect(attentionLine({ now, events: [ev('a')], overlaps: [overlap], role: 'coach', viewerPlayerId: null, rsvpError: true })).toBe('1 overlap · replies didn’t load');
  });
});

function tree(data: ChCalendarData) {
  return (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Calendar frozen data={data} />
        </div>
      </ToastProvider>
    </LazyMotion>
  );
}
const base = { today: DAY, nowHour: 9, anchor: DAY, view: 'day' as const, range: { from: '2026-11-29', to: '2026-12-12' } };

describe('CAL-1 on the phone', () => {
  it('the line sits under the title; a tap opens the Needs attention list, and a row opens its event', async () => {
    const user = userEvent.setup();
    const { container } = render(tree({ ...PREVIEW_CALENDAR, ...base, events: [ev('a')] }));
    const line = container.querySelector('.ch-calm-attn')!;
    expect(line.textContent).toBe('2 not accepted this week');
    await user.click(line as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: 'Needs attention' });
    await user.click(within(dialog).getByRole('button', { name: /2 not accepted/ }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Meeting a' })).toBeTruthy());
  });

  it('a player reads their owed replies; no line when nothing is due', () => {
    const { unmount } = render(tree({ ...PREVIEW_CALENDAR_PLAYER, ...base, events: [ev('a')] }));
    // The head's line is the player's next event; what they owe heads their card (approved iPhone design, 2026-12-30).
    expect(within(screen.getByRole('region', { name: 'To accept' })).getByText(/to accept$/).textContent).toMatch(/1.* to accept$/);
    unmount();
    const quiet = render(tree({ ...PREVIEW_CALENDAR_PLAYER, ...base, events: [ev('a', { rsvp: { jonah: 'accepted' } })] }));
    expect(quiet.container.querySelector('.ch-mt')).toBeNull();
    expect(quiet.container.textContent).not.toMatch(/to accept/i);
  });

  it('months from today, where this week was not read, neither head claims anything about it', () => {
    const far = { ...base, anchor: '2027-05-04', range: { from: '2027-03-14', to: '2027-07-17' } };
    const spring = ev('spring', { date: '2027-05-04', startIso: '2027-05-04T22:15:00Z' });
    const coach = render(tree({ ...PREVIEW_CALENDAR, ...far, events: [spring] }));
    expect(coach.container.textContent).not.toContain('Nothing needs you this week');
    expect(screen.getByRole('button', { name: 'Next day' })).toBeTruthy();
    coach.unmount();
    // The first event read is not their next one, and an empty window isn't "Nothing coming up".
    const player = render(tree({ ...PREVIEW_CALENDAR_PLAYER, ...far, events: [spring] }));
    expect(player.container.querySelector('.ch-calm-next')).toBeNull();
    expect(player.container.textContent).not.toContain('Nothing coming up');
  });

  it('a window that ends inside the days the words cover claims nothing, and still names an event it did read', () => {
    const short = { ...base, range: { from: '2026-08-09', to: '2026-12-06' } };
    const coach = render(tree({ ...PREVIEW_CALENDAR, ...short, events: [] }));
    expect(coach.container.textContent).not.toContain('Nothing needs you this week');
    coach.unmount();
    const none = render(tree({ ...PREVIEW_CALENDAR_PLAYER, ...short, events: [] }));
    expect(none.container.textContent).not.toContain('Nothing coming up');
    none.unmount();
    const one = render(tree({ ...PREVIEW_CALENDAR_PLAYER, ...short, events: [ev('a')] }));
    expect(one.container.querySelector('.ch-calm-next')!.textContent).toContain('Meeting a');
  });

  it('says nothing needs the coach only when classes and busy time loaded too', () => {
    const says = (over: Partial<ChCalendarData>) => {
      const { container, unmount } = render(tree({ ...PREVIEW_CALENDAR, ...base, events: [], ...over }));
      const yes = container.textContent!.includes('Nothing needs you this week');
      unmount();
      return yes;
    };
    expect(says({ classesError: false, busyError: false })).toBe(true);
    expect(says({ classesError: true })).toBe(false);
    expect(says({ busyError: true })).toBe(false);
  });

  it('a class over today’s part of a run that began yesterday is not "nothing"', () => {
    const run = ['2026-12-02', DAY, '2026-12-04'].map((date, i) => ev('trip', { date, type: 'tournament', rsvpRequired: false, start: i ? 0 : 7, end: 24, span: { from: '2026-12-02', to: '2026-12-04', start: 7, end: 16 } }));
    const lesson = ev('econ', { type: 'class', title: 'ECON 101', owner: 'jonah', people: [], rsvpRequired: false, start: 10, end: 11 });
    const coach = render(tree({ ...PREVIEW_CALENDAR, ...base, events: [...run, lesson] }));
    expect(coach.container.textContent).not.toContain('Nothing needs you this week');
    coach.unmount();
    render(tree({ ...PREVIEW_CALENDAR_PLAYER, ...base, events: [...run, lesson] }));
    expect(within(screen.getByRole('region', { name: 'Needs your attention' })).getByText(/Thu 10:00/)).toBeTruthy();
  });

  it.each(['day', 'month', 'agenda'] as const)('%s: the line under the date is always there, with its words or empty', (view) => {
    const line = (data: ChCalendarData) => {
      const { container, unmount } = render(tree({ ...data, view }));
      const at = container.querySelector(view === 'day' ? '.ch-calm-needs' : '.ch-calm-lead');
      const words = at && [...at.querySelectorAll('.ch-calm-needs__ok')].map((x) => x.textContent).join('|');
      unmount();
      return words;
    };
    const coach = { ...PREVIEW_CALENDAR, ...base, events: [] };
    const far = { anchor: '2027-05-04', range: { from: '2027-03-14', to: '2027-07-17' } };
    expect(line(coach)).toBe('Nothing needs you this week');
    expect(line({ ...PREVIEW_CALENDAR_PLAYER, ...base, range: { from: '2026-10-18', to: '2027-02-13' }, events: [] })).toBe('Nothing coming up');
    expect(line({ ...coach, eventsError: true })).toBe('Events didn’t load');
    expect(line({ ...coach, ...far })).toBe('');
  });
});
