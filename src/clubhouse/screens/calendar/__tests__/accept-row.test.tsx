import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), redirect: vi.fn() }));
const respond = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: respond }));
vi.mock('@/app/golf/actions/attendance', () => ({ getAttendanceReport: vi.fn(), markAttendance: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ updateGolfTravelItinerary: vi.fn(), getItineraryForEvent: vi.fn() }));

import type { ChCalEvent } from '../model';
import { MyNext, MyTasks } from '../my-tasks';
import { ToastProvider } from '../../../ui/Toast';

const DAY = '2026-12-03';
const now = { date: DAY, hour: 9 };
const ev = (id: string, over: Partial<ChCalEvent> = {}): ChCalEvent => ({
  id,
  type: 'meeting',
  title: `Meeting ${id}`,
  date: '2026-12-04',
  start: 18.25,
  end: 18.75,
  allDay: false,
  location: 'Clubhouse',
  notes: null,
  recurring: null,
  people: ['jonah'],
  rsvp: {},
  rsvpRequired: true,
  owner: null,
  busyOnly: false,
  instructor: null,
  pattern: null,
  canEdit: false,
  cancelled: false,
  seriesId: null,
  startIso: '2026-12-04T23:15:00Z',
  span: null,
  ...over,
});

const refresh = vi.fn();
const wrap = (ui: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {ui}
      </div>
    </ToastProvider>
  </LazyMotion>
);
const tasks = (events: ChCalEvent[]) => wrap(<MyTasks events={events} now={now} viewerId="jonah" onOpen={() => {}} onRefresh={refresh} />);
const accept = (id: string) => screen.getByRole('button', { name: `Accept Meeting ${id}` });
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const count = () => document.querySelector('.ch-mt__h .ch-num')!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  respond.mockReset().mockResolvedValue({ success: true });
  refresh.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Accept on a player’s row', () => {
  it('sends one accept for a double tap, says Accepted, then folds the row and reads the page again', async () => {
    const both = [ev('a'), ev('b', { date: '2026-12-05', startIso: '2026-12-05T23:15:00Z' })];
    const view = render(tasks(both));
    const key = accept('a');
    fireEvent.click(key);
    fireEvent.click(key);
    await settle();
    expect(respond.mock.calls).toEqual([['a', 'accepted']]);
    expect(screen.getByText('Meeting a').closest('li')!.querySelector('[role="status"]')!.textContent).toBe('Accepted');
    expect(refresh).not.toHaveBeenCalled();
    await settle(1200);
    expect(refresh).toHaveBeenCalledTimes(1);
    // The read is still on its way and says "pending": the row must not come back.
    expect(screen.queryByText('Meeting a')).toBeNull();
    expect(count().textContent).toMatch(/1.* to accept$/);
    view.rerender(tasks([ev('a', { rsvp: { jonah: 'accepted' } }), both[1]!]));
    expect(screen.queryByText('Meeting a')).toBeNull();
    expect(accept('b')).toBeTruthy();
  });

  it('the last one says All accepted while it holds, then the card goes', async () => {
    render(tasks([ev('a')]));
    fireEvent.click(accept('a'));
    await settle();
    expect(count().textContent).toBe('All accepted');
    await settle(1200);
    expect(document.querySelector('.ch-mt')).toBeNull();
  });

  it('refused or dropped, it goes back to Accept, keeps the count and says why', async () => {
    respond.mockResolvedValueOnce({ success: false, error: 'No' });
    render(tasks([ev('a')]));
    fireEvent.click(accept('a'));
    await settle();
    expect((accept('a') as HTMLButtonElement).disabled).toBe(false);
    expect(count().textContent).toMatch(/1.* to accept$/);
    expect(screen.getAllByText(/Couldn’t accept Meeting a/).length).toBeGreaterThan(0);
    respond.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(accept('a'));
    await settle(1200);
    expect((accept('a') as HTMLButtonElement).disabled).toBe(false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('leaving before the row has folded still reads the page again', async () => {
    const view = render(tasks([ev('a')]));
    fireEvent.click(accept('a'));
    await settle(200);
    view.unmount();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps the keyboard’s place: on the key while it says Accepted, then on the next row’s', async () => {
    render(tasks([ev('a'), ev('b', { date: '2026-12-05', startIso: '2026-12-05T23:15:00Z' })]));
    const key = accept('a') as HTMLButtonElement;
    key.focus();
    fireEvent.click(key);
    await settle();
    expect(key.disabled).toBe(false);
    expect(document.activeElement).toBe(key);
    expect(key.getAttribute('aria-label')).toBe('Accepted Meeting a');
    fireEvent.click(key);
    await settle(1200);
    expect(respond).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(accept('b'));
  });

  it('says All accepted only once the answer is in, and only of the days it covers', async () => {
    let answer!: (r: { success: boolean }) => void;
    respond.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const later = ev('z', { date: '2026-12-20', startIso: '2026-12-20T23:15:00Z' });
    render(wrap(<MyTasks events={[ev('a'), later]} now={now} viewerId="jonah" days={7} onOpen={() => {}} onRefresh={refresh} />));
    fireEvent.click(accept('a'));
    await settle();
    expect(count().textContent).toBe('');
    answer({ success: true });
    await settle();
    expect(count().textContent).toBe('All accepted this week');
  });

  it('after Cancel on a slow save the key comes back, and a late yes still lands', async () => {
    let answer!: (r: { success: boolean }) => void;
    respond.mockReturnValueOnce(new Promise((r) => (answer = r)));
    render(tasks([ev('a')]));
    fireEvent.click(accept('a'));
    await settle(20_500);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await settle();
    expect(accept('a')).toBeTruthy();
    expect(count().textContent).toMatch(/1.* to accept$/);
    answer({ success: true });
    await settle();
    expect(count().textContent).toBe('All accepted');
    await settle(1200);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('the desktop’s next event: Accept, then Accepted; a refusal keeps Accept', async () => {
    respond.mockResolvedValueOnce({ success: false, error: 'No' });
    render(wrap(<MyNext events={[ev('a')]} now={now} viewerId="jonah" onOpen={() => {}} onRefresh={refresh} />));
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await settle();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await settle();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(document.querySelector('.ch-mynext__yes')!.textContent).toBe('Accepted');
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
