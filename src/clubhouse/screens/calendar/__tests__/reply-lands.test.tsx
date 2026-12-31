import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen } from '@testing-library/react';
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
import { myAnswer } from '../reply-landing';
import { Calendar } from '../Calendar';
import { ToastProvider } from '../../../ui/Toast';
import { PREVIEW_CALENDAR_PLAYER } from '../../../preview/fixtures-calendar';
import '../../../__tests__/dialog-polyfill';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
  people: ['jonah', 'ava'],
  rsvp: {},
  rsvpRequired: true,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: false,
  cancelled: false,
  seriesId: null,
  startIso: '2026-12-03T23:15:00Z',
  span: null,
  ...over,
});

describe('CAL-12: the player’s own answer as a mark', () => {
  const now = { date: DAY, hour: 9 };
  it('their answer until the event starts, past a deadline; nothing for a coach, a cancelled event, or one not theirs', () => {
    expect(myAnswer(ev('m', { rsvp: { jonah: 'accepted' } }), 'jonah', now)).toBe('accepted');
    expect(myAnswer(ev('m', { rsvp: { jonah: 'maybe' }, rsvpDeadline: '2026-12-01T00:00:00Z' }), 'jonah', { ...now, ms: Date.parse('2026-12-03T14:00:00Z') })).toBe('maybe');
    expect(myAnswer(ev('m', { rsvp: { jonah: 'accepted' } }), 'jonah', { date: DAY, hour: 19 })).toBeNull();
    expect(myAnswer(ev('m', { rsvp: { jonah: 'accepted' } }), null, now)).toBeNull();
    expect(myAnswer(ev('m', { cancelled: true, rsvp: { jonah: 'accepted' } }), 'jonah', now)).toBeNull();
    expect(myAnswer(ev('m', { people: ['ava'] }), 'jonah', now)).toBeNull();
    expect(myAnswer(ev('m'), 'jonah', now)).toBe('pending');
  });
});

function tree(events: ChCalEvent[]) {
  const data: ChCalendarData = { ...PREVIEW_CALENDAR_PLAYER, today: DAY, nowHour: 9, anchor: DAY, view: 'day', range: { from: '2026-11-29', to: '2026-12-12' }, events };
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
const row = (id: string) => screen.getAllByText(`Meeting ${id}`).map((t) => t.closest<HTMLElement>('.ch-calm-agenda li')).find(Boolean)!;

describe('CAL-12 with the owner’s accept: a confirmed accept lands on its row', () => {
  it('first paint shows Accepted in green with no landing; an older Maybe or Can’t make it shows no mark', () => {
    render(tree([ev('a', { rsvp: { jonah: 'accepted' } }), ev('b', { rsvp: { jonah: 'maybe' }, start: 15 }), ev('c', { rsvp: { jonah: 'declined' }, start: 16 })]));
    expect(row('a').querySelector('.ch-calm-ev__mark')!.textContent).toBe('Accepted');
    expect(row('b').querySelector('.ch-calm-ev__mine')).toBeNull();
    expect(row('c').querySelector('.ch-calm-ev__mine')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Going|Can’t make it/);
    expect(document.querySelector('.is-landing')).toBeNull();
    expect(document.querySelector('li[data-ch-saved]')).toBeNull();
  });

  it('the re-read that confirms the accept: Accept crossfades to Accepted and the row takes the wash for 525 ms', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const view = render(tree([ev('a'), ev('b', { start: 15 })]));
    expect(row('a').querySelector('.ch-badge--warning')!.textContent).toBe('Accept');
    // Another player's accept arrives on the same read: only the viewer's row lands.
    view.rerender(tree([ev('a', { rsvp: { jonah: 'accepted' } }), ev('b', { start: 15, rsvp: { ava: 'accepted' } })]));
    const mine = row('a').querySelector('.ch-calm-ev__mine.is-landing')!;
    expect(mine.querySelector('.ch-calm-ev__mine-out')!.textContent).toBe('Accept');
    expect(mine.querySelector('.ch-calm-ev__mine-in')!.textContent).toBe('Accepted');
    expect(row('a').hasAttribute('data-ch-saved')).toBe(true);
    expect(row('b').hasAttribute('data-ch-saved')).toBe(false);
    act(() => void vi.advanceTimersByTime(525));
    expect(row('a').hasAttribute('data-ch-saved')).toBe(false);
    expect(row('a').querySelector('.is-landing')).toBeNull();
    expect(row('a').querySelector('.ch-calm-ev__mine')!.textContent).toBe('Accepted');
  });
});
